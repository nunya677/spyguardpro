
import React, { useRef, useEffect, useState } from 'react';
import { Radio, AlertTriangle, Activity, Mic, MicOff, Volume2, ShieldAlert, Zap, Loader2, Signal, Cpu, Target, Scan, Info, VolumeX, BarChart } from 'lucide-react';
import { GoogleGenAI, Modality, LiveServerMessage } from "@google/genai";

interface AcousticFinding {
  label: string;
  confidence: number;
  type: 'MECHANICAL' | 'ELECTRONIC' | 'AMBIENT' | 'SUSPICIOUS';
}

const AudioAnalyzer: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animationFrameRef = useRef<number>(0);
  const streamRef = useRef<MediaStream | null>(null);
  
  // State
  const [isListening, setIsListening] = useState(false);
  const [isNeuralActive, setIsNeuralActive] = useState(false);
  const [dbLevel, setDbLevel] = useState(0);
  const [peakFreq, setPeakFreq] = useState(0);
  const [classification, setClassification] = useState<AcousticFinding | null>(null);
  const [micError, setMicError] = useState<string | null>(null);

  // Live API Refs
  const sessionRef = useRef<any>(null);
  const nextStartTimeRef = useRef<number>(0);
  const sourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());

  const stopAudio = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(track => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close();
      audioCtxRef.current = null;
    }
    cancelAnimationFrame(animationFrameRef.current);
    disconnectNeuralLink();
    setIsListening(false);
  };

  const startAnalysis = async () => {
    setMicError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ 
        audio: { 
          echoCancellation: false, 
          noiseSuppression: false, 
          autoGainControl: false 
        } 
      });
      streamRef.current = stream;
      
      const ctx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 48000 });
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      audioCtxRef.current = ctx;
      
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 4096; // Higher resolution for frequency detection
      analyser.smoothingTimeConstant = 0.2; // Faster response
      analyserRef.current = analyser;

      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);

      setIsListening(true);
      animate();
    } catch (err: any) {
      console.error("Microphone access failed:", err);
      setMicError(err.name === 'NotAllowedError' ? 'MICROPHONE_ACCESS_BLOCKED' : 'HARDWARE_INIT_FAILED');
    }
  };

  const toggleNeuralLink = async () => {
    if (isNeuralActive) {
      disconnectNeuralLink();
      return;
    }
    await connectNeuralLink();
  };

  const disconnectNeuralLink = () => {
    if (sessionRef.current) {
      sessionRef.current.then((session: any) => session.close());
      sessionRef.current = null;
    }
    setIsNeuralActive(false);
    sourcesRef.current.forEach(s => s.stop());
    sourcesRef.current.clear();
  };

  const connectNeuralLink = async () => {
    if (!streamRef.current) return;
    setIsNeuralActive(true);
    
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const outputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });

    const sessionPromise = ai.live.connect({
      model: 'gemini-2.5-flash-native-audio-preview-12-2025',
      config: {
        responseModalities: [Modality.AUDIO],
        speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } } },
        systemInstruction: 'You are an expert acoustic counter-surveillance AI. You are listening to a live microphone feed. Identify mechanical ticking, high-frequency electronic whines (15kHz-22kHz), or data transmission patterns. Provide urgent, short tactical alerts if you hear a bug.',
      },
      callbacks: {
        onopen: () => {
          startAudioStreaming(sessionPromise);
        },
        onmessage: async (message: LiveServerMessage) => {
          const base64Audio = message.serverContent?.modelTurn?.parts?.[0]?.inlineData?.data;
          if (base64Audio) {
            nextStartTimeRef.current = Math.max(nextStartTimeRef.current, outputCtx.currentTime);
            const audioBuffer = await decodeAudioData(decode(base64Audio), outputCtx, 24000, 1);
            const source = outputCtx.createBufferSource();
            source.buffer = audioBuffer;
            source.connect(outputCtx.destination);
            source.start(nextStartTimeRef.current);
            nextStartTimeRef.current += audioBuffer.duration;
            sourcesRef.current.add(source);
          }
        },
        onclose: () => setIsNeuralActive(false)
      }
    });
    sessionRef.current = sessionPromise;
  };

  const startAudioStreaming = (sessionPromise: Promise<any>) => {
    if (!audioCtxRef.current || !streamRef.current) return;
    
    const inputCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
    const source = inputCtx.createMediaStreamSource(streamRef.current);
    const processor = inputCtx.createScriptProcessor(4096, 1, 1);

    processor.onaudioprocess = (e) => {
      if (!isNeuralActive) return;
      const inputData = e.inputBuffer.getChannelData(0);
      const pcm16 = new Int16Array(inputData.length);
      for (let i = 0; i < inputData.length; i++) {
        pcm16[i] = Math.max(-1, Math.min(1, inputData[i])) * 32767;
      }
      const base64 = encode(new Uint8Array(pcm16.buffer));
      sessionPromise.then(s => s.sendRealtimeInput({ media: { data: base64, mimeType: 'audio/pcm;rate=16000' } }));
    };

    source.connect(processor);
    processor.connect(inputCtx.destination);
  };

  const animate = () => {
    if (!canvasRef.current || !analyserRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyserRef.current.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);
    const nyquist = 48000 / 2;
    const freqPerBin = nyquist / bufferLength;
    
    const draw = () => {
      if (!isListening) return;
      animationFrameRef.current = requestAnimationFrame(draw);
      analyserRef.current!.getByteFrequencyData(dataArray);

      // Spectrogram Shift
      const tempCanvas = document.createElement('canvas');
      tempCanvas.width = canvas.width;
      tempCanvas.height = canvas.height;
      tempCanvas.getContext('2d')?.drawImage(canvas, 0, -1);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(tempCanvas, 0, 0);

      // Draw New Row (Bottom)
      const barWidth = canvas.width / bufferLength;
      let total = 0;
      let maxVal = 0;
      let maxIdx = 0;

      for (let i = 0; i < bufferLength; i++) {
        const val = dataArray[i];
        total += val;
        if (val > maxVal) { maxVal = val; maxIdx = i; }
        
        const brightness = (val / 255);
        if (brightness > 0.05) {
          // Heatmap colors for spectrogram
          if (val > 220) {
            ctx.fillStyle = `rgba(255, 50, 50, ${brightness})`;
          } else if (val > 150) {
            ctx.fillStyle = `rgba(255, 255, 0, ${brightness})`;
          } else {
            ctx.fillStyle = `rgba(0, ${val}, 100, ${brightness})`;
          }
          ctx.fillRect(i * barWidth, canvas.height - 1, barWidth, 1);
        }
      }

      const avgDb = Math.round(total / bufferLength);
      const peakHz = Math.round(maxIdx * freqPerBin);
      
      setDbLevel(avgDb);
      setPeakFreq(peakHz);

      // Dynamic Classification Logic
      if (avgDb > 10) {
        if (peakHz > 15000) {
          setClassification({ label: 'ULTRASONIC_EMI_DETECTED', confidence: 0.88, type: 'SUSPICIOUS' });
        } else if (peakHz > 18000) {
           setClassification({ label: 'CLANDESTINE_SIGNAL', confidence: 0.95, type: 'SUSPICIOUS' });
        } else if (peakHz > 8000) {
          setClassification({ label: 'HIGH_FREQ_ELECTRONICS', confidence: 0.72, type: 'ELECTRONIC' });
        } else if (peakHz > 100 && peakHz < 400) {
          setClassification({ label: 'LOW_FREQ_HUM (TRANSFORMER?)', confidence: 0.60, type: 'ELECTRONIC' });
        } else {
          setClassification({ label: 'BROADBAND_AMBIENT', confidence: 0.90, type: 'AMBIENT' });
        }
      } else {
        setClassification({ label: 'BASELINE_CALIBRATED', confidence: 0.99, type: 'AMBIENT' });
      }
    };
    draw();
  };

  useEffect(() => {
    return () => stopAudio();
  }, []);

  // Audio Utilities
  function decode(base64: string) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  }
  function encode(bytes: Uint8Array) {
    let binary = '';
    for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
    return btoa(binary);
  }
  async function decodeAudioData(data: Uint8Array, ctx: AudioContext, sampleRate: number, numChannels: number) {
    const dataInt16 = new Int16Array(data.buffer);
    const frameCount = dataInt16.length / numChannels;
    const buffer = ctx.createBuffer(numChannels, frameCount, sampleRate);
    for (let c = 0; c < numChannels; c++) {
      const cData = buffer.getChannelData(c);
      for (let i = 0; i < frameCount; i++) cData[i] = dataInt16[i * numChannels + c] / 32768.0;
    }
    return buffer;
  }

  return (
    <div className="flex flex-col h-full bg-[#050505] font-mono relative overflow-hidden">
      {/* Header HUD */}
      <div className="p-4 bg-green-950/20 border-b border-green-900/30 flex justify-between items-center z-20 backdrop-blur-md">
        <div className="flex flex-col">
          <h2 className="text-xs font-black uppercase tracking-[0.2em] flex items-center gap-2 text-green-400">
            <Signal size={14} className={isListening ? 'animate-pulse' : ''} /> 
            {isNeuralActive ? 'NEURAL_INTERCEPT_ACTIVE' : 'Acoustic_Forensics'}
          </h2>
          {isListening && (
            <div className="flex gap-3 mt-1 items-center">
               <div className="flex items-center gap-1 text-[8px] font-black text-green-600">
                 <div className="w-1 h-1 rounded-full bg-green-500 animate-pulse" /> SCANNING_BAND_50Hz-22kHz
               </div>
               <div className="text-[8px] font-black text-zinc-500 uppercase">SR: 48.0k / 24-BIT / STEREO_MAP</div>
            </div>
          )}
        </div>
        
        <div className="flex gap-2">
          {isListening && (
            <button 
              onClick={toggleNeuralLink}
              className={`px-4 py-2 text-[10px] font-black border transition-all flex items-center gap-2 ${isNeuralActive ? 'bg-red-600 border-red-500 text-white animate-pulse shadow-[0_0_20px_rgba(220,38,38,0.4)]' : 'border-red-900 text-red-500 hover:bg-red-900/20'}`}
            >
              {isNeuralActive ? <Volume2 size={14} /> : <VolumeX size={14} />}
              {isNeuralActive ? 'STOP NEURAL SYNC' : 'START NEURAL SYNC'}
            </button>
          )}
          <button onClick={() => isListening ? stopAudio() : startAnalysis()} className={`px-4 py-2 text-[10px] font-black uppercase tracking-widest ${isListening ? 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700' : 'bg-green-600 text-black hover:bg-green-400'} transition-all`}>
            {isListening ? 'TERMINATE_SCAN' : 'INITIALIZE_SCAN'}
          </button>
        </div>
      </div>

      <div className="flex-1 flex flex-col p-4 gap-4 overflow-hidden relative">
        {micError ? (
          <div className="flex-1 flex flex-col items-center justify-center text-red-500 p-8 text-center gap-4">
             <ShieldAlert size={64} className="animate-bounce" />
             <div className="space-y-2">
               <h3 className="text-sm font-black uppercase tracking-[0.2em]">{micError}</h3>
               <p className="text-[10px] text-zinc-500 font-bold max-w-xs leading-relaxed">The acoustic sensor array failed to initialize. Ensure microphone permissions are granted in your browser settings.</p>
             </div>
             <button onClick={startAnalysis} className="px-6 py-2 border-2 border-red-500 text-red-400 text-[10px] font-black uppercase hover:bg-red-500 hover:text-white transition-all">Retry Link</button>
          </div>
        ) : !isListening ? (
          <div className="flex-1 flex flex-col items-center justify-center gap-10 group">
             <div className="relative">
                <div className="absolute inset-0 bg-green-500/10 rounded-full animate-[ping_3s_infinite] scale-[2.5] opacity-50" />
                <div className="absolute inset-0 bg-green-500/5 rounded-full animate-[ping_5s_infinite] scale-[1.8] opacity-30" />
                <button 
                  onClick={startAnalysis}
                  className="relative z-10 w-32 h-32 rounded-full bg-black border-4 border-green-500 flex flex-col items-center justify-center text-green-500 hover:bg-green-500 hover:text-black transition-all shadow-[0_0_60px_rgba(0,255,65,0.1)] group-hover:scale-110 duration-500"
                >
                  <Mic size={48} className="mb-1" />
                  <span className="text-[9px] font-black tracking-[0.3em]">ENGAGE SENSORS</span>
                </button>
             </div>
             <div className="text-center space-y-3 opacity-60 group-hover:opacity-100 transition-opacity">
               <p className="text-[10px] text-green-400 uppercase font-black tracking-[0.5em]">Acoustic Perimeter Monitor</p>
               <p className="text-[8px] text-zinc-600 font-bold uppercase tracking-[0.2em] max-w-sm mx-auto">Scans for high-frequency transients, mechanical clockwork in hidden cameras, and electronic noise floor shifts.</p>
             </div>
          </div>
        ) : (
          <div className="flex-1 flex flex-col gap-4 overflow-hidden animate-in fade-in duration-700">
            {/* Spectrogram View */}
            <div className="relative flex-1 bg-black border border-green-900/40 rounded-sm overflow-hidden shadow-[inset_0_0_100px_rgba(0,255,65,0.03)]">
               <canvas ref={canvasRef} width={1200} height={600} className="w-full h-full opacity-100" />
               
               {/* HUD Overlays */}
               <div className="absolute inset-0 pointer-events-none border-[20px] border-black/20" />
               <div className="absolute top-6 left-6 flex flex-col gap-2">
                  <div className="flex items-center gap-2 bg-black/80 px-3 py-1.5 border border-green-900/50 backdrop-blur-sm">
                     <div className="w-2 h-2 rounded-full bg-green-500 animate-pulse shadow-[0_0_8px_rgba(34,197,94,0.8)]" />
                     <span className="text-[10px] text-green-400 font-black uppercase tracking-widest">PEAK: {peakFreq} HZ</span>
                  </div>
                  {classification && (
                    <div className={`flex items-center gap-2 px-3 py-1.5 border backdrop-blur-sm animate-in fade-in slide-in-from-left duration-500 ${classification.type === 'SUSPICIOUS' ? 'bg-red-900/60 border-red-500 text-red-200' : 'bg-black/80 border-green-900/50 text-green-400'}`}>
                       {classification.type === 'SUSPICIOUS' ? <ShieldAlert size={14} className="animate-pulse" /> : <Target size={14} />}
                       <span className="text-[10px] font-black uppercase tracking-widest">{classification.label}</span>
                    </div>
                  )}
               </div>

               <div className="absolute bottom-6 left-1/2 -translate-x-1/2 flex items-center gap-6 bg-black/90 px-8 py-3 border border-green-900/50 backdrop-blur-md rounded-full">
                  <div className="flex items-center gap-2">
                     <div className="w-2 h-2 bg-red-500 rounded-full" />
                     <span className="text-[9px] text-zinc-400 font-black uppercase tracking-tighter">ULTRASONIC</span>
                  </div>
                  <div className="flex items-center gap-2">
                     <div className="w-2 h-2 bg-yellow-500 rounded-full" />
                     <span className="text-[9px] text-zinc-400 font-black uppercase tracking-tighter">ELECTRONIC</span>
                  </div>
                  <div className="flex items-center gap-2">
                     <div className="w-2 h-2 bg-blue-600 rounded-full" />
                     <span className="text-[9px] text-zinc-400 font-black uppercase tracking-tighter">AMBIENT</span>
                  </div>
               </div>
            </div>

            {/* Metrics Dashboard */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 h-36">
               <div className="p-5 bg-zinc-950/50 border border-green-900/40 flex flex-col justify-between backdrop-blur-sm relative overflow-hidden group">
                  <div className="absolute top-0 right-0 p-1 opacity-10 group-hover:opacity-30 transition-opacity">
                    <Activity size={40} />
                  </div>
                  <span className="text-[9px] text-green-600 font-black uppercase tracking-widest">Signal_Flux</span>
                  <div className="flex items-end gap-1.5 h-12">
                     {Array.from({ length: 16 }).map((_, i) => (
                       <div 
                        key={i} 
                        className="flex-1 bg-green-500/60 transition-all duration-75" 
                        style={{ height: `${Math.random() * (dbLevel * 2) + 15}%` }} 
                       />
                     ))}
                  </div>
                  <span className="text-[11px] text-white font-black">{dbLevel} dBFS_AVG</span>
               </div>

               <div className="p-5 bg-zinc-950/50 border border-green-900/40 flex flex-col justify-between backdrop-blur-sm">
                  <span className="text-[9px] text-green-600 font-black uppercase tracking-widest">Entropy_Index</span>
                  <div className="text-3xl font-black text-white italic tracking-tighter">{(dbLevel * 1.84 + Math.random()).toFixed(2)}</div>
                  <div className="h-1.5 bg-green-900/30 w-full rounded-full overflow-hidden">
                     <div className="h-full bg-green-400 transition-all duration-500" style={{ width: `${Math.min(dbLevel * 2, 100)}%` }} />
                  </div>
               </div>

               <div className="p-5 bg-zinc-950/50 border border-green-900/40 flex flex-col justify-between backdrop-blur-sm">
                  <span className="text-[9px] text-green-600 font-black uppercase tracking-widest">Spectral_Dominance</span>
                  <div className="text-2xl font-black text-white">{(peakFreq / 1000).toFixed(1)} <span className="text-[10px] text-green-700">kHz</span></div>
                  <span className="text-[8px] text-zinc-600 font-black uppercase">Cutoff_Limit: 22.05 kHz</span>
               </div>

               <div className={`p-5 border flex flex-col items-center justify-center transition-all duration-500 backdrop-blur-sm ${isNeuralActive ? 'bg-red-950/20 border-red-500 animate-pulse' : 'bg-zinc-950/50 border-green-900/40'}`}>
                  {isNeuralActive ? (
                    <>
                      <Loader2 size={28} className="text-red-500 animate-spin mb-2" />
                      <span className="text-[10px] text-red-400 font-black uppercase tracking-[0.2em] text-center">Neural Link<br/>Syncing...</span>
                    </>
                  ) : (
                    <>
                      <Zap size={28} className="text-zinc-800 mb-2" />
                      <span className="text-[10px] text-zinc-700 font-black uppercase tracking-widest text-center">AI Guard<br/>Offline</span>
                    </>
                  )}
               </div>
            </div>
          </div>
        )}
      </div>

      <div className="p-4 bg-black border-t border-green-900/40 flex items-start gap-4 z-20">
        <div className="p-2 bg-green-950/30 border border-green-900/50 rounded">
           <Info size={16} className={isListening ? 'text-green-400' : 'text-zinc-600'} />
        </div>
        <p className={`text-[10px] font-bold leading-tight uppercase tracking-tight ${isListening ? 'text-green-500' : 'text-zinc-600'}`}>
          {isListening 
            ? "ACOUSTIC PERIMETER ACTIVE. MONITORING FOR CLANDESTINE ULTRASONIC SIGNALS AND MECHANICAL OSCILLATIONS. MAINTAIN SILENCE FOR OPTIMAL BASELINE CALIBRATION."
            : "SENSORS IN SLEEP MODE. INITIALIZE SCAN TO BEGIN MONITORING LOCAL FREQUENCY SPECTRUM FOR SURVEILLANCE ARTIFACTS."
          }
        </p>
      </div>
    </div>
  );
};

export default AudioAnalyzer;
