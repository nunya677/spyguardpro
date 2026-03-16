
import React, { useRef, useEffect, useState } from 'react';
import { Camera, RefreshCw, Zap, Scan, ShieldAlert, Loader2, X, Layers, Crosshair, Target, Eye, AlertTriangle, Info, Activity, ShieldX, Thermometer, Flame, Mic, MicOff, Volume2, VolumeX, Terminal, BrainCircuit, Sparkles, Database } from 'lucide-react';
import { GoogleGenAI, Modality, LiveServerMessage, Type } from "@google/genai";

type FilterMode = 'standard' | 'glint' | 'ir' | 'thermal' | 'heatmap' | 'night' | 'edge';

interface HudAlert {
  id: string;
  text: string;
  type: 'INFO' | 'WARN' | 'CRITICAL' | 'AI_FINDING';
  timestamp: number;
}

interface Hotspot {
  id: string;
  x: number;
  y: number;
  temp: number;
  intensity: number;
}

interface FlareSource {
  x: number;
  y: number;
  intensity: number;
}

const VisualScanner: React.FC = () => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const thermalCanvasRef = useRef<HTMLCanvasElement>(null);
  const flareCanvasRef = useRef<HTMLCanvasElement>(null);
  const heatmapDisplayCanvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  
  const [filterMode, setFilterMode] = useState<FilterMode>('glint');
  const [isCameraReady, setIsCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isLiveLinkActive, setIsLiveLinkActive] = useState(false);
  const [hudAlerts, setHudAlerts] = useState<HudAlert[]>([]);
  const [hotspots, setHotspots] = useState<Hotspot[]>([]);
  const [primaryHotspot, setPrimaryHotspot] = useState<Hotspot | null>(null);
  const [flareSources, setFlareSources] = useState<FlareSource[]>([]);
  const [isThermalOverlayActive, setIsThermalOverlayActive] = useState(false);
  const [isFlareSimActive, setIsFlareSimActive] = useState(false);
  const [isLensScanning, setIsLensScanning] = useState(false);
  const [lensSignature, setLensSignature] = useState<any>(null);
  const [lockedGlint, setLockedGlint] = useState<FlareSource | null>(null);
  const [thermalIntensity, setThermalIntensity] = useState(1.0);
  const [thermalPalette, setThermalPalette] = useState<'ironbow' | 'rainbow' | 'grayscale' | 'fire' | 'ice'>('ironbow');
  
  // Live API Refs
  const sessionRef = useRef<any>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const requestRef = useRef<number>(0);

  const performLensScan = async () => {
    if (!videoRef.current || !lockedGlint) return;
    setIsLensScanning(true);
    setLensSignature(null);
    logAlert("INIT_LENS_SIGNATURE_ANALYSIS", "INFO");

    try {
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 480;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      const base64Data = canvas.toDataURL('image/jpeg', 0.9).split(',')[1];

      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [{
          parts: [
            { inlineData: { data: base64Data, mimeType: 'image/jpeg' } },
            { text: "Analyze the light reflection at the center of this frame. Is it a camera lens? Identify lens type (Pinhole, CMOS, CCD), probable aperture, and surveillance risk level. Return JSON." }
          ]
        }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              isLens: { type: Type.BOOLEAN },
              lensType: { type: Type.STRING },
              riskLevel: { type: Type.STRING, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] },
              details: { type: Type.STRING },
              confidence: { type: Type.NUMBER }
            }
          }
        }
      });

      const result = JSON.parse(response.text);
      setLensSignature(result);
      if (result.isLens) {
        logAlert(`LENS_CONFIRMED: ${result.lensType}`, "CRITICAL");
      } else {
        logAlert("FALSE_POSITIVE_REFRACTION", "INFO");
      }
    } catch (e) {
      console.error("Lens Scan Error:", e);
      logAlert("SCAN_FAILED", "WARN");
    } finally {
      setIsLensScanning(false);
    }
  };

  const filters: { mode: FilterMode; label: string; desc: string }[] = [
    { mode: 'standard', label: 'STD', desc: 'Natural Spectrum' },
    { mode: 'glint', label: 'GLINT', desc: 'Optic Reflection' },
    { mode: 'ir', label: 'IR', desc: 'Spectral Inversion' },
    { mode: 'thermal', label: 'HEAT', desc: 'Thermal Simulation' },
    { mode: 'heatmap', label: 'HMAP', desc: 'IR Heat Mapping' },
    { mode: 'night', label: 'NVG', desc: 'Low Light Amp' },
    { mode: 'edge', label: 'EDGE', desc: 'Structure Isolation' },
  ];

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) videoRef.current.srcObject = null;
    cancelAnimationFrame(requestRef.current);
  };

  const setupCamera = async () => {
    setCameraError(null);
    setIsCameraReady(false);
    stopCamera();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: true
      });
      if (videoRef.current) {
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        videoRef.current.oncanplay = () => setIsCameraReady(true);
        await videoRef.current.play();
      }
    } catch (err: any) {
      setCameraError(`HARDWARE_FAILURE: ${err.message || 'Unknown protocol error'}`);
    }
  };

  // Thermal color mapping supporting multiple palettes
  const getThermalColor = (intensity: number) => {
    const v = Math.max(0, Math.min(1, intensity * thermalIntensity));
    
    switch (thermalPalette) {
      case 'rainbow':
        if (v < 0.25) return [0, v * 4 * 255, 255, 200];
        if (v < 0.5) return [0, 255, (1 - (v - 0.25) * 4) * 255, 200];
        if (v < 0.75) return [(v - 0.5) * 4 * 255, 255, 0, 200];
        return [255, (1 - (v - 0.75) * 4) * 255, 0, 200];
      
      case 'grayscale':
        return [v * 255, v * 255, v * 255, 200];
      
      case 'fire':
        if (v < 0.33) return [v * 3 * 255, 0, 0, 200];
        if (v < 0.66) return [255, (v - 0.33) * 3 * 255, 0, 200];
        return [255, 255, (v - 0.66) * 3 * 255, 200];
      
      case 'ice':
        if (v < 0.33) return [0, 0, v * 3 * 255, 200];
        if (v < 0.66) return [0, (v - 0.33) * 3 * 255, 255, 200];
        return [(v - 0.66) * 3 * 255, 255, 255, 200];

      case 'ironbow':
      default:
        if (v < 0.2) return [0, 0, v * 5 * 255, 200]; 
        if (v < 0.4) return [(v - 0.2) * 5 * 255, 0, 255, 200]; 
        if (v < 0.6) return [255, 0, 255 - (v - 0.4) * 5 * 255, 200]; 
        if (v < 0.8) return [255, (v - 0.6) * 5 * 255, 0, 200]; 
        return [255, 255, (v - 0.8) * 5 * 255, 200]; 
    }
  };

  useEffect(() => {
    if (!isCameraReady || !videoRef.current) return;

    const processOverlays = () => {
      if (!videoRef.current) return;
      const video = videoRef.current;

      // GLINT/FLARE PROCESSING
      if (isFlareSimActive && flareCanvasRef.current) {
        const fCanvas = flareCanvasRef.current;
        const fCtx = fCanvas.getContext('2d');
        if (fCtx) {
          fCanvas.width = video.clientWidth;
          fCanvas.height = video.clientHeight;
          fCtx.clearRect(0, 0, fCanvas.width, fCanvas.height);

          // Sub-sample to detect bright spots (glints)
          const offC = document.createElement('canvas');
          offC.width = 160; offC.height = 90;
          const offCtx = offC.getContext('2d', { willReadFrequently: true });
          if (offCtx) {
            offCtx.drawImage(video, 0, 0, 160, 90);
            const data = offCtx.getImageData(0, 0, 160, 90).data;
            const spots: FlareSource[] = [];
            for (let y = 0; y < 90; y += 3) {
              for (let x = 0; x < 160; x += 3) {
                const i = (y * 160 + x) * 4;
                const br = (data[i] + data[i+1] + data[i+2]) / 3;
                if (br > 245) {
                   spots.push({ x: (x/160)*fCanvas.width, y: (y/90)*fCanvas.height, intensity: br/255 });
                }
              }
            }
            // Cluster reduction
            const filtered: FlareSource[] = [];
            spots.forEach(s => {
              if (!filtered.some(f => Math.abs(f.x - s.x) < 40 && Math.abs(f.y - s.y) < 40)) filtered.push(s);
            });
            setFlareSources(filtered.slice(0, 5));
            
            // Auto-lock strongest glint if none locked
            if (filtered.length > 0 && !lockedGlint) {
              setLockedGlint(filtered[0]);
            } else if (filtered.length === 0) {
              setLockedGlint(null);
            }

            filtered.slice(0, 5).forEach(s => drawFlare(fCtx, s.x, s.y, fCanvas.width, fCanvas.height, s.intensity));
          }
        }
      }

      // THERMAL/HEATMAP PROCESSING
      if (isThermalOverlayActive && heatmapDisplayCanvasRef.current && thermalCanvasRef.current) {
        const hCanvas = heatmapDisplayCanvasRef.current;
        const hCtx = hCanvas.getContext('2d');
        const dCtx = thermalCanvasRef.current.getContext('2d', { willReadFrequently: true });
        if (hCtx && dCtx) {
          hCanvas.width = video.clientWidth;
          hCanvas.height = video.clientHeight;
          
          const resX = 40; const resY = 22;
          thermalCanvasRef.current.width = resX;
          thermalCanvasRef.current.height = resY;
          dCtx.drawImage(video, 0, 0, resX, resY);
          
          const pixels = dCtx.getImageData(0, 0, resX, resY).data;
          const heatC = document.createElement('canvas');
          heatC.width = resX; heatC.height = resY;
          const heatCtx = heatC.getContext('2d');
          if (heatCtx) {
            const hImgData = heatCtx.createImageData(resX, resY);
            const hData = hImgData.data;
            const newHotspots: Hotspot[] = [];
            let maxLum = 0;
            let bestSpot: Hotspot | null = null;

            for (let i = 0; i < pixels.length; i += 4) {
              const lum = (0.299 * pixels[i] + 0.587 * pixels[i+1] + 0.114 * pixels[i+2]) / 255;
              const color = getThermalColor(lum);
              hData[i] = color[0]; hData[i+1] = color[1]; hData[i+2] = color[2]; hData[i+3] = 160;
              
              const px = (i/4)%resX; const py = Math.floor((i/4)/resX);
              const currentIntensity = lum;
              
              if (currentIntensity > maxLum) {
                maxLum = currentIntensity;
                bestSpot = { id: 'primary', x: (px/resX)*100, y: (py/resY)*100, temp: 36 + lum*12, intensity: lum };
              }

              if (lum > 0.85 && (i/4)%8 === 0) {
                newHotspots.push({ id: `${px}-${py}`, x: (px/resX)*100, y: (py/resY)*100, temp: 36 + lum*10, intensity: lum });
              }
            }
            heatCtx.putImageData(hImgData, 0, 0);
            hCtx.clearRect(0, 0, hCanvas.width, hCanvas.height);
            hCtx.imageSmoothingEnabled = true;
            hCtx.drawImage(heatC, 0, 0, hCanvas.width, hCanvas.height);
            
            setHotspots(newHotspots.slice(0, 5));
            if (maxLum > 0.6) {
              setPrimaryHotspot(bestSpot);
            } else {
              setPrimaryHotspot(null);
            }
          }
        }
      }

      requestRef.current = requestAnimationFrame(processOverlays);
    };

    requestRef.current = requestAnimationFrame(processOverlays);
    return () => cancelAnimationFrame(requestRef.current);
  }, [isCameraReady, isFlareSimActive, isThermalOverlayActive, thermalIntensity, thermalPalette]);

  const drawFlare = (ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, intensity: number) => {
    const isLocked = lockedGlint && Math.abs(lockedGlint.x - x) < 10 && Math.abs(lockedGlint.y - y) < 10;
    
    ctx.lineWidth = isLocked ? 2 : 1;
    ctx.strokeStyle = isLocked ? 'rgba(239, 68, 68, 0.8)' : `rgba(34, 197, 94, ${0.8 * intensity})`;
    const size = (isLocked ? 35 : 25) * intensity;
    
    ctx.strokeRect(x - size, y - size, size * 2, size * 2);
    
    if (isLocked) {
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(x, y, size * 1.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.beginPath();
    ctx.moveTo(x - 8, y); ctx.lineTo(x + 8, y);
    ctx.moveTo(x, y - 8); ctx.lineTo(x, y + 8);
    ctx.stroke();
    
    const grad = ctx.createRadialGradient(x, y, 0, x, y, 120 * intensity);
    grad.addColorStop(0, isLocked ? `rgba(239, 68, 68, ${0.5 * intensity})` : `rgba(255, 255, 255, ${0.5 * intensity})`);
    grad.addColorStop(0.3, isLocked ? `rgba(239, 68, 68, ${0.1 * intensity})` : `rgba(34, 197, 94, ${0.1 * intensity})`);
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
  };

  useEffect(() => {
    setupCamera();
    return () => { stopCamera(); disconnectLiveLink(); };
  }, []);

  const disconnectLiveLink = () => {
    if (sessionRef.current) { 
      sessionRef.current.then((session: any) => session.close());
      sessionRef.current = null; 
    }
    setIsLiveLinkActive(false);
    sourcesRef.current.forEach(s => s.stop());
    sourcesRef.current.clear();
  };

  const connectLiveLink = async () => {
    if (isLiveLinkActive) { disconnectLiveLink(); return; }
    setIsLiveLinkActive(true);
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    if (!audioContextRef.current) { audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 }); }
    const sessionPromise = ai.live.connect({
      model: 'gemini-2.5-flash-native-audio-preview-12-2025',
      config: {
        responseModalities: [Modality.AUDIO],
        outputAudioTranscription: {}, 
        systemInstruction: 'Search for hidden surveillance lenses. Provide immediate, brief voice alerts if identified.',
      },
      callbacks: {
        onopen: () => { logAlert("NEURAL_SYNC_ESTABLISHED", "INFO"); startStreamingFrames(sessionPromise); },
        onmessage: async (message: LiveServerMessage) => {
          if (message.serverContent?.outputTranscription?.text) {
            logAlert(`AI: ${message.serverContent.outputTranscription.text}`, 'AI_FINDING');
          }
          const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
          if (base64Audio && audioContextRef.current) {
            const ctx = audioContextRef.current;
            nextStartTimeRef.current = Math.max(nextStartTimeRef.current, ctx.currentTime);
            const audioBuffer = await decodeAudioData(decode(base64Audio), ctx, 24000, 1);
            const source = ctx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(ctx.destination);
            source.start(nextStartTimeRef.current);
            nextStartTimeRef.current += audioBuffer.duration;
            sourcesRef.current.add(source);
          }
        },
        onclose: () => setIsLiveLinkActive(false),
      }
    });
    sessionRef.current = sessionPromise;
  };

  const startStreamingFrames = (sessionPromise: Promise<any>) => {
    const frameInterval = setInterval(() => {
      if (!isLiveLinkActive || !videoRef.current) { clearInterval(frameInterval); return; }
      const canvas = document.createElement('canvas');
      canvas.width = 480; canvas.height = 270;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(async (blob) => {
        if (blob) {
          const base64Data = await blobToBase64(blob);
          sessionPromise.then(session => session.sendRealtimeInput({ media: { data: base64Data, mimeType: 'image/jpeg' } }));
        }
      }, 'image/jpeg', 0.5);
    }, 400); 
  };

  const logAlert = (text: string, type: 'INFO' | 'WARN' | 'CRITICAL' | 'AI_FINDING') => {
    const id = Math.random().toString();
    setHudAlerts(prev => [{ id, text, type, timestamp: Date.now() }, ...prev].slice(0, 4));
    setTimeout(() => { setHudAlerts(prev => prev.filter(a => a.id !== id)); }, 5000);
  };

  const decode = (base64: string) => {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  };

  const decodeAudioData = async (data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number) => {
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
    for (let c = 0; c < numChannels; c++) {
      const cData = buffer.getChannelData(c);
      for (let i = 0; i < frameCount; i++) cData[i] = dataInt16[i * numChannels + c] / 32768.0;
    }
    return buffer;
  };

  const blobToBase64 = (blob: Blob): Promise<string> => {
    return new Promise(r => { const rd = new FileReader(); rd.onloadend = () => r((rd.result as string).split(',')[1]); rd.readAsDataURL(blob); });
  };

  const getFilterStyle = () => {
    switch (filterMode) {
      case 'glint': return 'brightness(1.1) contrast(1.4) saturate(0) sepia(1) hue-rotate(-60deg)';
      case 'ir': return 'invert(100%) contrast(1.3) brightness(1.2) grayscale(100%)';
      case 'thermal': return 'hue-rotate(180deg) saturate(5) brightness(1.1)';
      case 'heatmap': return 'grayscale(1) invert(1) contrast(1.1) sepia(1) hue-rotate(240deg) saturate(8)';
      case 'night': return 'sepia(1) hue-rotate(80deg) brightness(1.8) contrast(1.1) saturate(1.8)';
      case 'edge': return 'grayscale(1) contrast(500%) invert(1)';
      default: return 'none';
    }
  };

  return (
    <div className="flex flex-col h-full bg-black relative font-mono overflow-hidden">
      <canvas ref={canvasRef} className="hidden" />
      <canvas ref={thermalCanvasRef} className="hidden" />
      
      <div className="p-4 border-b border-green-900/40 flex justify-between items-center z-50 bg-black/80 backdrop-blur-md">
        <h2 className="text-[10px] font-black uppercase tracking-widest flex items-center gap-2 text-green-400">
          <Scan size={14} className={isLiveLinkActive ? 'animate-pulse text-red-500' : ''} /> 
          {isLiveLinkActive ? 'Neural Link Active' : 'Optical Array'}
        </h2>
        
        <div className="flex gap-2">
          <button onClick={() => setIsFlareSimActive(!isFlareSimActive)} className={`px-3 py-1.5 text-[9px] font-black border transition-all ${isFlareSimActive ? 'bg-cyan-600 border-cyan-400 text-white' : 'border-zinc-700 text-zinc-400'}`}>GLINT_SIM</button>
          <button onClick={() => setIsThermalOverlayActive(!isThermalOverlayActive)} className={`px-3 py-1.5 text-[9px] font-black border transition-all ${isThermalOverlayActive ? 'bg-orange-600 border-orange-400 text-white' : 'border-zinc-700 text-zinc-400'}`}>THERMAL</button>
          <button onClick={connectLiveLink} className={`px-3 py-1.5 text-[9px] font-black border transition-all ${isLiveLinkActive ? 'bg-red-600 border-red-400 text-white' : 'border-green-600 text-green-400'}`}>SYNC_LINK</button>
          <button onClick={() => setFilterMode(filters[(filters.findIndex(f => f.mode === filterMode) + 1) % filters.length].mode)} className="px-3 py-1.5 text-[9px] font-black border border-green-500 text-green-300 bg-green-500/10 uppercase">{filters.find(f => f.mode === filterMode)?.label}</button>
        </div>
      </div>

      <div className="relative flex-1 bg-zinc-950 overflow-hidden">
        {isThermalOverlayActive && (
          <div className="absolute top-4 right-4 z-50 bg-black/80 border border-orange-500/30 p-3 backdrop-blur-md w-48 space-y-3 animate-in slide-in-from-right duration-300">
            <div className="flex items-center justify-between">
              <span className="text-[8px] font-black text-orange-400 uppercase tracking-widest">Thermal Config</span>
              <Thermometer size={12} className="text-orange-500" />
            </div>
            
            <div className="space-y-1">
              <div className="flex justify-between text-[7px] text-zinc-500 uppercase">
                <span>Intensity</span>
                <span className="text-orange-400">{(thermalIntensity * 100).toFixed(0)}%</span>
              </div>
              <input 
                type="range" min="0.5" max="2.0" step="0.1" 
                value={thermalIntensity} 
                onChange={(e) => setThermalIntensity(parseFloat(e.target.value))}
                className="w-full h-1 bg-zinc-800 rounded-lg appearance-none cursor-pointer accent-orange-500"
              />
            </div>

            <div className="space-y-1">
              <span className="text-[7px] text-zinc-500 uppercase">Palette</span>
              <div className="grid grid-cols-3 gap-1">
                {(['ironbow', 'rainbow', 'grayscale', 'fire', 'ice'] as const).map(p => (
                  <button 
                    key={p}
                    onClick={() => setThermalPalette(p)}
                    className={`text-[7px] py-1 border font-bold uppercase transition-all ${thermalPalette === p ? 'bg-orange-600 border-orange-400 text-white' : 'border-zinc-800 text-zinc-500 hover:border-zinc-600'}`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {!isCameraReady && <div className="absolute inset-0 flex flex-col items-center justify-center bg-black z-40"><Loader2 className="w-8 h-8 text-green-500 animate-spin mb-2" /><p className="text-[10px] uppercase font-black tracking-widest">Calibrating...</p></div>}
        <video ref={videoRef} autoPlay playsInline muted style={{ filter: getFilterStyle() }} className="w-full h-full object-cover" />
        <canvas ref={heatmapDisplayCanvasRef} className={`absolute inset-0 pointer-events-none z-10 w-full h-full object-cover transition-opacity duration-500 ${isThermalOverlayActive ? 'opacity-100' : 'opacity-0'}`} />
        <canvas ref={flareCanvasRef} className={`absolute inset-0 pointer-events-none z-20 w-full h-full transition-opacity duration-500 ${isFlareSimActive ? 'opacity-100' : 'opacity-0'}`} />

        <div className="absolute inset-0 pointer-events-none z-30">
          <div className="scanline opacity-20" />
          
          {isFlareSimActive && lockedGlint && (
            <div className="absolute -translate-x-1/2 -translate-y-1/2 z-50 pointer-events-auto" style={{ left: `${(lockedGlint.x / (videoRef.current?.clientWidth || 1)) * 100}%`, top: `${(lockedGlint.y / (videoRef.current?.clientHeight || 1)) * 100}%` }}>
              <div className="flex flex-col items-center">
                <button 
                  onClick={performLensScan}
                  disabled={isLensScanning}
                  className={`px-4 py-2 rounded-full border-2 font-black text-[10px] uppercase tracking-widest shadow-2xl transition-all ${isLensScanning ? 'bg-zinc-800 border-zinc-600 text-zinc-500' : 'bg-red-600 border-red-400 text-white hover:scale-110 active:scale-95'}`}
                >
                  {isLensScanning ? 'Analyzing...' : 'Analyze Glint'}
                </button>
                
                {lensSignature && (
                  <div className="mt-4 w-48 bg-black/90 border border-red-500/50 p-3 backdrop-blur-xl animate-in fade-in zoom-in duration-300">
                    <div className="flex justify-between items-start mb-2">
                      <div className={`text-[8px] font-black px-1 ${lensSignature.isLens ? 'bg-red-600 text-white' : 'bg-zinc-600 text-zinc-300'}`}>
                        {lensSignature.isLens ? 'LENS_DETECTED' : 'NATURAL_REFRACTION'}
                      </div>
                      <button onClick={() => setLensSignature(null)} className="text-zinc-500 hover:text-white"><X size={10} /></button>
                    </div>
                    
                    {lensSignature.isLens && (
                      <div className="space-y-1.5">
                        <div className="text-[11px] text-white font-bold">{lensSignature.lensType}</div>
                        <div className="flex justify-between text-[8px]">
                          <span className="text-zinc-500">RISK_LEVEL:</span>
                          <span className={lensSignature.riskLevel === 'CRITICAL' || lensSignature.riskLevel === 'HIGH' ? 'text-red-500' : 'text-orange-500'}>{lensSignature.riskLevel}</span>
                        </div>
                        <div className="text-[9px] text-zinc-400 leading-tight italic">"{lensSignature.details}"</div>
                        <div className="pt-1 border-t border-zinc-800 flex justify-between items-center">
                          <span className="text-[7px] text-zinc-600 uppercase">Confidence</span>
                          <span className="text-[9px] text-green-500 font-bold">{(lensSignature.confidence * 100).toFixed(0)}%</span>
                        </div>
                      </div>
                    )}
                    
                    {!lensSignature.isLens && (
                      <div className="text-[9px] text-zinc-500 italic">"No optical signature detected. Likely ambient reflection or non-surveillance hardware."</div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}

          {isThermalOverlayActive && hotspots.map(spot => (
            <div key={spot.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${spot.x}%`, top: `${spot.y}%` }}>
              <div className="w-2 h-2 rounded-full bg-orange-500/40" />
            </div>
          ))}

          {isThermalOverlayActive && primaryHotspot && (
            <div className="absolute -translate-x-1/2 -translate-y-1/2 z-40 transition-all duration-100 ease-out" style={{ left: `${primaryHotspot.x}%`, top: `${primaryHotspot.y}%` }}>
              <div className="relative">
                <div className="w-6 h-6 border border-red-500 rounded-sm animate-[spin_4s_linear_infinite]" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-1 h-1 bg-red-500 rounded-full" />
                </div>
                <div className="absolute -top-6 -left-2 flex flex-col items-start">
                  <div className="flex items-center gap-1 bg-red-600 text-white text-[8px] px-1 font-black uppercase tracking-tighter">
                    <Target size={8} /> HOTSPOT_TRACK
                  </div>
                  <div className="bg-black/80 border border-red-500/50 px-1 py-0.5 text-[10px] text-red-400 font-black whitespace-nowrap">
                    {primaryHotspot.temp.toFixed(1)}°C
                  </div>
                </div>
                <div className="absolute top-1/2 left-full w-4 h-[1px] bg-red-500/50 ml-1" />
                <div className="absolute top-1/2 left-full ml-5 text-[7px] text-red-500/80 font-bold uppercase whitespace-nowrap">
                  SIG_THERMAL_SOURCE
                </div>
              </div>
            </div>
          )}

          <div className="absolute top-8 left-6 space-y-2">
            {hudAlerts.map(alert => (
              <div key={alert.id} className={`px-3 py-1.5 border-l-4 bg-black/80 text-[9px] font-black uppercase shadow-lg ${alert.type === 'AI_FINDING' ? 'border-cyan-500 text-cyan-400' : 'border-green-500 text-green-400 animate-pulse'}`}>
                {alert.text}
              </div>
            ))}
          </div>
          <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 opacity-20">
            <Crosshair size={120} className="text-green-500 stroke-[0.5]" />
          </div>
        </div>
      </div>
    </div>
  );
};

export default VisualScanner;
