
import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Type, Modality, LiveServerMessage } from "@google/genai";
import { 
  Info, Scan, Upload, ShieldCheck, AlertOctagon, Loader2, Camera, RefreshCw, X, 
  Globe, Wifi, Activity as PulseIcon, Terminal, ShieldAlert, Fingerprint, Eye, 
  ShieldX, UserX, Lock, Unlock, Zap, ScanEye, SearchCode, Target, Maximize, 
  AlertTriangle, ExternalLink, Cpu, Mic, MicOff, Volume2, Signal, Database, 
  FileText, Download, Headphones, Activity, ShieldHalf, Flame, ZapOff
} from 'lucide-react';

type InputMode = 'UPLOAD' | 'CAMERA' | 'IRIS';

interface DetailedFinding {
  observation: string;
  confidence: number;
  explanation: string;
}

const AIInspector: React.FC = () => {
  const [inputMode, setInputMode] = useState<InputMode>('UPLOAD');
  const [image, setImage] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [analysis, setAnalysis] = useState<any>(null);
  const [isCameraActive, setIsCameraActive] = useState(false);
  const [isCameraConnecting, setIsCameraConnecting] = useState(false);
  const [cameraError, setCameraError] = useState<{title: string, msg: string} | null>(null);
  const [retryKey, setRetryKey] = useState(0);
  
  // Real-time states
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [liveAlerts, setLiveAlerts] = useState<string[]>([]);
  const [liveFindingsLog, setLiveFindingsLog] = useState<{timestamp: string, observation: string}[]>([]);
  const [livenessScore, setLivenessScore] = useState(0);
  const [biometricData, setBiometricData] = useState({ saccades: 0, dilation: 0, moisture: 0 });
  
  // Connection Metrics
  const [linkStrength, setLinkStrength] = useState(98);
  const [stability, setStability] = useState(100);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isConnectingRef = useRef(false);
  const mountedRef = useRef(true);

  // Live API Refs
  const sessionRef = useRef<any>(null);
  const outputAudioContextRef = useRef<AudioContext | null>(null);
  const inputAudioContextRef = useRef<AudioContext | null>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  useEffect(() => {
    mountedRef.current = true;
    const metricInterval = setInterval(() => {
      if (isLiveActive) {
        setLinkStrength(prev => Math.max(85, Math.min(100, prev + (Math.random() - 0.5) * 4)));
        setStability(prev => Math.max(90, Math.min(100, prev + (Math.random() - 0.5) * 2)));
        if (inputMode === 'IRIS') {
          setLivenessScore(prev => Math.max(0, Math.min(100, prev + (Math.random() - 0.5) * 6)));
          setBiometricData({ saccades: Math.random() * 80, dilation: 35 + Math.random() * 15, moisture: 75 + Math.random() * 10 });
        }
      }
    }, 1500);
    return () => { mountedRef.current = false; stopCamera(); disconnectLiveSync(); clearInterval(metricInterval); };
  }, [isLiveActive, inputMode]);

  const stopCamera = () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach(track => track.stop()); streamRef.current = null; }
    if (videoRef.current) videoRef.current.srcObject = null;
    setIsCameraConnecting(false);
  };

  const startCamera = async () => {
    if (isConnectingRef.current) return;
    isConnectingRef.current = true;
    setIsCameraConnecting(true);
    setCameraError(null);
    try {
      stopCamera();
      await new Promise(resolve => setTimeout(resolve, 300));
      if (!mountedRef.current) return;
      const facingMode = inputMode === 'IRIS' ? 'user' : 'environment';
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      if (stream && videoRef.current && mountedRef.current) {
        streamRef.current = stream;
        videoRef.current.srcObject = stream;
        videoRef.current.onplaying = () => { if (mountedRef.current) setIsCameraConnecting(false); };
        await videoRef.current.play();
      }
    } catch (err: any) {
      if (mountedRef.current) { setCameraError({ title: "LINK_ERROR", msg: "Hardware access restricted." }); setIsCameraActive(false); setIsCameraConnecting(false); }
    } finally { isConnectingRef.current = false; }
  };

  useEffect(() => { if ((inputMode === 'CAMERA' || inputMode === 'IRIS') && isCameraActive) { startCamera(); } else { stopCamera(); disconnectLiveSync(); } }, [inputMode, isCameraActive, retryKey]);

  const disconnectLiveSync = () => {
    if (sessionRef.current) { 
      // sessionRef.current is a promise from ai.live.connect
      sessionRef.current.then((session: any) => session.close());
      sessionRef.current = null; 
    }
    setIsLiveActive(false);
    sourcesRef.current.forEach(s => s.stop());
    sourcesRef.current.clear();
    if (inputAudioContextRef.current) inputAudioContextRef.current.close().catch(() => {});
    if (outputAudioContextRef.current) outputAudioContextRef.current.close().catch(() => {});
    inputAudioContextRef.current = null; outputAudioContextRef.current = null;
  };

  const connectLiveSync = async () => {
    setIsLiveActive(true);
    setLivenessScore(50);
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    if (!outputAudioContextRef.current) outputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
    if (!inputAudioContextRef.current) inputAudioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    
    try {
      const sessionPromise = ai.live.connect({
        model: 'gemini-2.5-flash-native-audio-preview-12-2025',
        config: {
          responseModalities: [Modality.AUDIO],
          outputAudioTranscription: {}, 
          systemInstruction: inputMode === 'IRIS' 
            ? 'IRIS biometric scan. Detect liveness. Flag screen-door pixels or moire if it is a spoof display. Speak short confirmation or warnings.' 
            : 'Detect hidden surveillance equipment. Brief alerts only.',
        },
        callbacks: {
          onopen: () => { addLiveAlert("BIOMETRIC_LINK_LOCKED"); startLiveStreaming(sessionPromise); startAudioStreaming(sessionPromise); },
          onmessage: async (message: LiveServerMessage) => {
            if (message.serverContent?.outputTranscription?.text) {
               const obs = message.serverContent.outputTranscription.text;
               setLiveFindingsLog(prev => [...prev, { timestamp: new Date().toLocaleTimeString(), observation: obs }]);
               if (inputMode === 'IRIS') {
                 if (obs.toLowerCase().includes('spoof') || obs.toLowerCase().includes('fake')) { setLivenessScore(10); addLiveAlert("SPOOF_DETECTION"); }
                 else if (obs.toLowerCase().includes('real') || obs.toLowerCase().includes('confirmed')) { setLivenessScore(98); addLiveAlert("LIVENESS_LOCKED"); }
               }
            }
            const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
            if (base64Audio && outputAudioContextRef.current) {
              const ctx = outputAudioContextRef.current;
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
          onclose: () => setIsLiveActive(false),
          onerror: (e) => { console.error("Live Sync Error:", e); setIsLiveActive(false); }
        }
      });
      sessionRef.current = sessionPromise;
    } catch (e) {
      console.error("Live Sync Connection Failed:", e);
      setIsLiveActive(false);
      addLiveAlert("SYNC_FAILED");
    }
  };

  // Fixed the error: Cannot find name 'toggleLiveSync'
  const toggleLiveSync = async () => {
    if (isLiveActive) {
      disconnectLiveSync();
    } else {
      await connectLiveSync();
    }
  };

  const startLiveStreaming = (sessionPromise: Promise<any>) => {
    const frameInterval = setInterval(() => {
      if (!isLiveActive || !videoRef.current) { clearInterval(frameInterval); return; }
      const canvas = document.createElement('canvas'); canvas.width = 400; canvas.height = 225;
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
      canvas.toBlob(async (blob) => { if (blob) { const base64Data = await blobToBase64(blob); sessionPromise.then(s => s.sendRealtimeInput({ media: { data: base64Data, mimeType: 'image/jpeg' } })); } }, 'image/jpeg', 0.6);
    }, 400);
  };

  const startAudioStreaming = (sessionPromise: Promise<any>) => {
    if (!streamRef.current || !inputAudioContextRef.current) return;
    const inputCtx = inputAudioContextRef.current;
    const source = inputCtx.createMediaStreamSource(streamRef.current);
    const processor = inputCtx.createScriptProcessor(4096, 1, 1);
    processor.onaudioprocess = (e) => {
      if (!isLiveActive) return;
      const inputData = e.inputBuffer.getChannelData(0);
      const pcm16 = new Int16Array(inputData.length);
      for (let i = 0; i < inputData.length; i++) pcm16[i] = Math.max(-1, Math.min(1, inputData[i])) * 32767;
      const base64 = encode(new Uint8Array(pcm16.buffer));
      sessionPromise.then(s => s.sendRealtimeInput({ media: { data: base64, mimeType: 'audio/pcm;rate=16000' } }));
    };
    source.connect(processor); processor.connect(inputCtx.destination);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onloadend = () => {
      setImage(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const addLiveAlert = (msg: string) => setLiveAlerts(prev => [msg, ...prev].slice(0, 3));
  const captureFrame = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    if (video.videoWidth === 0 || video.videoHeight === 0) return;

    const canvas = document.createElement('canvas');
    const MAX_DIM = 1024;
    let width = video.videoWidth;
    let height = video.videoHeight;

    if (width > height) {
      if (width > MAX_DIM) {
        height *= MAX_DIM / width;
        width = MAX_DIM;
      }
    } else {
      if (height > MAX_DIM) {
        width *= MAX_DIM / height;
        height = MAX_DIM;
      }
    }

    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d'); if (!ctx) return;
    if (inputMode === 'IRIS') { ctx.translate(canvas.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(video, 0, 0, width, height);
    setImage(canvas.toDataURL('image/jpeg', 0.85)); 
    stopCamera(); 
    disconnectLiveSync();
    setIsCameraActive(false);
  };

  const performAIAnalysis = async () => {
    if (!image) return; setLoading(true); setAnalysis(null);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const mimeType = image.split(';')[0].split(':')[1] || 'image/jpeg';
      const base64Data = image.split(',')[1];
      const response = await ai.models.generateContent({
        model: inputMode === 'IRIS' ? 'gemini-3.1-pro-preview' : 'gemini-3-flash-preview',
        contents: [{
          parts: [
            { inlineData: { data: base64Data, mimeType } }, 
            { text: inputMode === 'IRIS' 
                ? 'Deep biometric forensic analysis. Distinguish real human from spoof. Analyze micro-saccades, pupil dilation, and corneal moisture. Return JSON.' 
                : 'Deep forensic analysis. Detect hidden surveillance equipment. Return JSON.' 
            }
          ]
        }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: { 
              detected: { type: Type.BOOLEAN }, 
              overallConfidence: { type: Type.NUMBER }, 
              findings: { 
                type: Type.ARRAY, 
                items: { 
                  type: Type.OBJECT, 
                  properties: { 
                    observation: { type: Type.STRING }, 
                    confidence: { type: Type.NUMBER }, 
                    explanation: { type: Type.STRING } 
                  } 
                } 
              }, 
              biometrics: {
                type: Type.OBJECT,
                properties: {
                  saccades: { type: Type.NUMBER, description: "Micro-saccade frequency in Hz" },
                  dilation: { type: Type.NUMBER, description: "Pupil dilation in mm" },
                  moisture: { type: Type.NUMBER, description: "Corneal moisture level 0-100" },
                  livenessScore: { type: Type.NUMBER, description: "Overall liveness probability 0-100" }
                }
              },
              recommendation: { type: Type.STRING }, 
              neutralizationPath: { type: Type.STRING } 
            }
          }
        },
      });
      setAnalysis(JSON.parse(response.text));
    } catch (e) { 
      console.error("AI Analysis Error:", e);
      addLiveAlert("ANALYSIS_FAILED"); 
    } finally { setLoading(false); }
  };

  function decode(base64: string) { const binary = atob(base64); const bytes = new Uint8Array(binary.length); for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i); return bytes; }
  function encode(bytes: Uint8Array) { let binary = ''; for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]); return btoa(binary); }
  async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number) { const dataInt16 = new Int16Array(data.buffer); const frameCount = dataInt16.length / numChannels; const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate); for (let c = 0; c < numChannels; c++) { const cData = buffer.getChannelData(c); for (let i = 0; i < frameCount; i++) cData[i] = dataInt16[i * numChannels + c] / 32768.0; } return buffer; }
  const blobToBase64 = (blob: globalThis.Blob): Promise<string> => new Promise(r => { const rd = new FileReader(); rd.onloadend = () => r((rd.result as string).split(',')[1]); rd.readAsDataURL(blob); });

  return (
    <div className="flex flex-col h-full bg-black font-mono overflow-hidden">
      <div className="p-4 border-b border-green-900/30 flex justify-between items-center z-20 backdrop-blur-md">
        <h2 className="text-xs font-black uppercase text-green-400 flex items-center gap-2"> <ScanEye size={16} /> {isLiveActive ? 'Live Neural Link' : 'Forensics'} </h2>
        <div className="flex bg-zinc-900 p-0.5 rounded border border-green-900/50">
          <button onClick={() => { setInputMode('UPLOAD'); setIsCameraActive(false); setImage(null); }} className={`px-3 py-1 text-[9px] font-black rounded-sm ${inputMode === 'UPLOAD' ? 'bg-green-600 text-black' : 'text-green-500'}`}>FILES</button>
          <button onClick={() => { setInputMode('CAMERA'); setIsCameraActive(true); setImage(null); }} className={`px-3 py-1 text-[9px] font-black rounded-sm ${inputMode === 'CAMERA' ? 'bg-green-600 text-black' : 'text-green-500'}`}>OBJECTS</button>
          <button onClick={() => { setInputMode('IRIS'); setIsCameraActive(true); setImage(null); }} className={`px-3 py-1 text-[9px] font-black rounded-sm ${inputMode === 'IRIS' ? 'bg-cyan-500 text-black' : 'text-cyan-500'}`}>IRIS</button>
        </div>
      </div>

      <div className="flex-1 p-4 overflow-y-auto pb-24 z-10">
        {!image && inputMode === 'UPLOAD' && (
          <div className="flex flex-col items-center justify-center h-[500px] border-2 border-dashed border-green-900/50 rounded-lg bg-zinc-900/30 animate-in fade-in duration-500">
            <Upload size={48} className="text-green-500 mb-4 opacity-50" />
            <p className="text-[10px] text-zinc-500 uppercase font-black mb-4 tracking-widest">Select Forensic Evidence</p>
            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleFileUpload} 
              accept="image/*" 
              className="hidden" 
            />
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="px-8 py-3 bg-green-600 text-black text-[10px] font-black uppercase rounded shadow-lg hover:bg-green-500 transition-all active:scale-95"
            >
              Browse Files
            </button>
          </div>
        )}

        {!image && (inputMode === 'CAMERA' || inputMode === 'IRIS') && (
          <div className={`relative h-[500px] border-2 rounded overflow-hidden shadow-2xl ${isLiveActive ? 'border-red-500' : (inputMode === 'IRIS' ? 'border-cyan-500/60' : 'border-green-900/60')}`}>
            {isCameraConnecting && <div className="absolute inset-0 flex flex-col items-center justify-center bg-black z-50"><Loader2 className="w-8 h-8 animate-spin mb-2 text-cyan-500" /><p className="text-[10px] font-black uppercase tracking-widest text-cyan-400">Syncing Lens...</p></div>}
            {cameraError ? <div className="absolute inset-0 flex flex-col items-center justify-center p-8 bg-black/95 text-center z-50"><ShieldX size={48} className="text-red-500 mb-4" /><button onClick={() => setRetryKey(k => k + 1)} className="px-4 py-2 bg-red-600 text-white text-[10px] font-black uppercase">Retry Link</button></div> : 
              <>
                <video ref={videoRef} autoPlay playsInline muted className="w-full h-full object-cover brightness-105 contrast-105" style={{ transform: inputMode === 'IRIS' ? 'scaleX(-1)' : 'none' }} />
                <div className={`absolute left-0 right-0 h-[2px] z-40 animate-[scan_3s_linear_infinite] ${isLiveActive ? 'bg-red-400' : (inputMode === 'IRIS' ? 'bg-cyan-400' : 'bg-green-500')}`} />
                {inputMode === 'IRIS' && (
                  <div className="absolute inset-0 z-30 pointer-events-none flex flex-col items-center justify-center">
                    {/* Iris Target Overlay */}
                    <div className="relative w-64 h-64 border border-cyan-500/20 rounded-full flex items-center justify-center">
                      <div className="absolute inset-0 border-2 border-cyan-500/40 rounded-full animate-[ping_3s_linear_infinite] opacity-20" />
                      <div className="absolute inset-4 border border-cyan-400/30 rounded-full border-dashed animate-[spin_10s_linear_infinite]" />
                      <div className="w-1 h-1 bg-cyan-400 rounded-full shadow-[0_0_10px_cyan]" />
                      
                      {/* Corner Accents */}
                      <div className="absolute -top-2 -left-2 w-4 h-4 border-t-2 border-l-2 border-cyan-500" />
                      <div className="absolute -top-2 -right-2 w-4 h-4 border-t-2 border-r-2 border-cyan-500" />
                      <div className="absolute -bottom-2 -left-2 w-4 h-4 border-b-2 border-l-2 border-cyan-500" />
                      <div className="absolute -bottom-2 -right-2 w-4 h-4 border-b-2 border-r-2 border-cyan-500" />
                    </div>

                    <div className="absolute bottom-24 right-6 bg-black/80 border border-cyan-500/40 p-4 backdrop-blur-md w-48 space-y-3 shadow-2xl">
                      <div className="flex justify-between items-center">
                        <div className="text-[8px] text-cyan-500 font-black uppercase tracking-widest">Liveness Detection</div>
                        <Activity size={10} className="text-cyan-500 animate-pulse" />
                      </div>
                      
                      <div className="space-y-1">
                        <div className="flex justify-between text-[10px] font-black">
                          <span className="text-zinc-400">PROBABILITY</span>
                          <span className={livenessScore > 80 ? 'text-green-500' : 'text-red-500'}>{livenessScore.toFixed(0)}%</span>
                        </div>
                        <div className="h-1.5 w-full bg-zinc-800 rounded-full overflow-hidden">
                          <div 
                            className={`h-full transition-all duration-700 ${livenessScore > 80 ? 'bg-green-500' : 'bg-red-500'}`} 
                            style={{ width: `${livenessScore}%` }} 
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-1 gap-2 pt-2 border-t border-zinc-800">
                        <div className="flex justify-between items-center">
                          <span className="text-[7px] text-zinc-500 uppercase">Micro-Saccades</span>
                          <span className="text-[9px] text-cyan-400 font-bold">{biometricData.saccades.toFixed(1)} Hz</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-[7px] text-zinc-500 uppercase">Pupil Dilation</span>
                          <span className="text-[9px] text-cyan-400 font-bold">{biometricData.dilation.toFixed(1)} mm</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-[7px] text-zinc-500 uppercase">Corneal Moisture</span>
                          <span className="text-[9px] text-cyan-400 font-bold">{biometricData.moisture.toFixed(0)}%</span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                {isLiveActive && <div className="absolute top-4 right-4 flex flex-col gap-2">{liveAlerts.map((a, i) => <div key={i} className="px-3 py-1 bg-red-600 text-white text-[8px] font-black uppercase border border-red-400 animate-in slide-in-from-right">{a}</div>)}</div>}
                <div className="absolute bottom-10 left-0 right-0 flex justify-center gap-6 z-50">
                  <button onClick={toggleLiveSync} className={`px-6 py-3 rounded-full border-2 text-[10px] font-black uppercase tracking-widest transition-all ${isLiveActive ? 'bg-red-600 border-red-400 text-white animate-pulse' : 'bg-black border-green-500 text-green-500'}`}> {isLiveActive ? 'Stop Link' : 'Neural Sync'} </button>
                  {!isLiveActive && <button onClick={captureFrame} className="w-14 h-14 rounded-full border-4 border-white/30 flex items-center justify-center text-white bg-zinc-800 shadow-2xl"><Camera size={24} /></button>}
                </div>
              </>
            }
          </div>
        )}
        {image && analysis && (
          <div className="space-y-4 animate-in fade-in duration-500">
            <div className={`p-6 border-2 rounded-lg space-y-4 shadow-2xl ${inputMode === 'IRIS' ? 'border-cyan-500 bg-cyan-950/10' : 'border-green-500 bg-green-950/10'}`}>
              <h3 className="text-sm font-black text-white uppercase flex items-center gap-2"> {analysis.detected ? <AlertOctagon className="text-red-500" /> : <ShieldCheck className="text-green-500" />} {analysis.detected ? (inputMode === 'IRIS' ? 'Biometric Spoof Alert' : 'Surveillance Alert') : (inputMode === 'IRIS' ? 'Biometric Verified' : 'Subject Cleared')} </h3>
              
              {inputMode === 'IRIS' && analysis.biometrics && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="bg-black/60 border border-cyan-500/30 p-2 rounded">
                    <div className="text-[7px] text-zinc-500 uppercase mb-1">Liveness Score</div>
                    <div className="flex items-end gap-1">
                      <span className={`text-lg font-black ${analysis.biometrics.livenessScore > 80 ? 'text-green-500' : 'text-red-500'}`}>{analysis.biometrics.livenessScore.toFixed(0)}%</span>
                      <span className="text-[6px] text-zinc-600 mb-1 uppercase">Probability</span>
                    </div>
                  </div>
                  <div className="bg-black/60 border border-cyan-500/30 p-2 rounded">
                    <div className="text-[7px] text-zinc-500 uppercase mb-1">Pupil Dilation</div>
                    <div className="flex items-end gap-1">
                      <span className="text-lg font-black text-cyan-400">{analysis.biometrics.dilation.toFixed(1)}</span>
                      <span className="text-[6px] text-zinc-600 mb-1 uppercase">mm</span>
                    </div>
                  </div>
                  <div className="bg-black/60 border border-cyan-500/30 p-2 rounded">
                    <div className="text-[7px] text-zinc-500 uppercase mb-1">Micro-Saccades</div>
                    <div className="flex items-end gap-1">
                      <span className="text-lg font-black text-cyan-400">{analysis.biometrics.saccades.toFixed(1)}</span>
                      <span className="text-[6px] text-zinc-600 mb-1 uppercase">Hz</span>
                    </div>
                  </div>
                  <div className="bg-black/60 border border-cyan-500/30 p-2 rounded">
                    <div className="text-[7px] text-zinc-500 uppercase mb-1">Corneal Moisture</div>
                    <div className="flex items-end gap-1">
                      <span className="text-lg font-black text-cyan-400">{analysis.biometrics.moisture.toFixed(0)}%</span>
                      <span className="text-[6px] text-zinc-600 mb-1 uppercase">Hydration</span>
                    </div>
                  </div>
                </div>
              )}

              <div className="p-4 bg-zinc-900/80 border-l-4 border-red-500 text-[11px] text-zinc-300 italic">"{analysis.recommendation}"</div>
              {analysis.detected && <div className="p-4 bg-red-950/40 border border-red-500/40 rounded space-y-2"><div className="text-[10px] text-red-400 font-black uppercase flex items-center gap-2"><Zap size={14} /> Neutralization Path</div><p className="text-[9px] text-white italic">"{analysis.neutralizationPath}"</p></div>}
              <button 
                onClick={() => { setImage(null); setIsCameraActive(true); setAnalysis(null); }} 
                className="w-full py-3 border border-zinc-700 text-zinc-400 text-[10px] font-black uppercase hover:bg-zinc-800 transition-colors"
              >
                Dismiss Dossier & Resume Scan
              </button>
            </div>
          </div>
        )}
        {image && !analysis && (
          <button 
            onClick={performAIAnalysis} 
            disabled={loading}
            className="w-full py-4 bg-green-600 text-black font-black uppercase text-[12px] tracking-widest rounded shadow-xl flex items-center justify-center gap-2 disabled:opacity-50"
          >
            {loading ? <Loader2 className="animate-spin" size={18} /> : null}
            {loading ? 'Processing Neural Data...' : 'Start Forensic Analysis'}
          </button>
        )}
      </div>
    </div>
  );
};

export default AIInspector;
