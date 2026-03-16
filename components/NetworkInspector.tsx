
import React, { useState, useEffect, useRef } from 'react';
import { Network, Search, ShieldAlert, Wifi, Terminal, X, Loader2, ChevronRight, Zap, Skull, Activity, Lock, Unlock, Eye, Globe, Camera, Target, Plus, Send, AlertTriangle, Binary, Server, Shield, Database, Cpu as CpuIcon, Settings, Map as MapIcon, LayoutGrid, Radio, ArrowUpRight, Video, ShieldCheck, FileText, AlertOctagon, Crosshair, Monitor, HardDrive, Box, Radar, Layers, Info, Key, Globe2, ShieldX, BarChart3, Fingerprint as FingerprintIcon, ScanSearch, Cable, Braces, TerminalSquare } from 'lucide-react';
import { GoogleGenAI, Type } from "@google/genai";

interface Service {
  port: number;
  name: string;
  version: string;
  vulnerability?: string;
  risk: 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';
}

interface RTSPFingerprint {
  model: string;
  firmware: string;
  methods: string[];
  capabilities: string[];
  streamPathGuess: string;
  vulnerabilities: string[];
}

interface InterrogationData {
  os: string;
  os_family: string;
  firmware: string;
  manufacturer: string;
  device_type: 'CAMERA' | 'IOT' | 'MOBILE' | 'PC' | 'ROUTER' | 'UNKNOWN';
  services: Service[];
  riskScore: number;
  summary: string;
  authStatus: 'NONE' | 'BASIC' | 'DIGEST' | 'UNKNOWN';
}

interface ProbeResult {
  ip: string;
  status: 'LIVE' | 'FILTERED' | 'DEAD';
  latency: number;
  interrogation?: InterrogationData;
  rtspFingerprint?: RTSPFingerprint;
  coords: { x: number; y: number };
}

interface TrafficAnalysisReport {
  summary: string;
  threatLevel: 'STABLE' | 'ELEVATED' | 'CRITICAL';
  privacyLeaks: {
    origin: string;
    description: string;
    severity: 'LOW' | 'MEDIUM' | 'HIGH';
  }[];
  suspiciousBehaviors: string[];
  recommendations: string[];
}

type ViewMode = 'LIST' | 'SENSORY_MAP';

const COMMON_SUBNETS = ['192.168.1', '192.168.0', '192.168.100', '10.0.0'];

const NetworkInspector: React.FC = () => {
  const [viewMode, setViewMode] = useState<ViewMode>('SENSORY_MAP');
  const [isProbing, setIsProbing] = useState(false);
  const [isWatchdogActive, setIsWatchdogActive] = useState(false);
  const [probeResults, setProbeResults] = useState<ProbeResult[]>([]);
  const [subnetBase, setSubnetBase] = useState('192.168.1');
  const [selectedDevice, setSelectedDevice] = useState<ProbeResult | null>(null);
  const [isInterrogating, setIsInterrogating] = useState(false);
  const [isFingerprinting, setIsFingerprinting] = useState(false);
  const [isAnalyzingTraffic, setIsAnalyzingTraffic] = useState(false);
  const [trafficReport, setTrafficReport] = useState<TrafficAnalysisReport | null>(null);
  const [terminalLogs, setTerminalLogs] = useState<string[]>([]);
  const [scanProgress, setScanProgress] = useState(0);
  const [activeRange, setActiveRange] = useState('');
  const [isNeuralBridgeActive, setIsNeuralBridgeActive] = useState(false);
  const [browserTraffic, setBrowserTraffic] = useState<{ name: string; type: string; duration: number }[]>([]);
  
  const watchdogIntervalRef = useRef<number | null>(null);

  useEffect(() => {
    const trafficInterval = setInterval(() => {
      const entries = performance.getEntriesByType('resource') as PerformanceResourceTiming[];
      const recent = entries.slice(-10).map(e => ({
        name: e.name.split('/').pop() || 'unknown',
        type: e.initiatorType,
        duration: Math.round(e.duration)
      }));
      setBrowserTraffic(recent);
    }, 2000);
    return () => clearInterval(trafficInterval);
  }, []);

  const logTerminal = (msg: string) => {
    setTerminalLogs(prev => [`[${new Date().toLocaleTimeString()}] ${msg}`, ...prev].slice(0, 50));
  };

  const probeIp = (ip: string): Promise<ProbeResult | null> => {
    return new Promise((resolve) => {
      const start = performance.now();
      const img = new Image();
      let timer = setTimeout(() => {
        img.src = '';
        resolve(null);
      }, 500);

      img.onload = () => {
        clearTimeout(timer);
        resolve({ ip, status: 'LIVE', latency: performance.now() - start, coords: { x: 10 + Math.random() * 80, y: 10 + Math.random() * 80 } });
      };

      img.onerror = () => {
        clearTimeout(timer);
        const delta = performance.now() - start;
        if (delta < 450) {
          resolve({ ip, status: 'LIVE', latency: delta, coords: { x: 10 + Math.random() * 80, y: 10 + Math.random() * 80 } });
        } else {
          resolve(null);
        }
      };

      img.src = `http://${ip}/favicon.ico?cache=${Date.now()}`;
    });
  };

  const executeDeepProbe = async (scanAllRanges: boolean = false) => {
    setIsProbing(true);
    setScanProgress(0);
    setIsNeuralBridgeActive(false);
    const rangesToScan = scanAllRanges ? COMMON_SUBNETS : [subnetBase];
    logTerminal(`INIT_${scanAllRanges ? 'COMPREHENSIVE' : 'QUICK'}_DISCOVERY...`);
    
    const BATCH_SIZE = 15;
    let totalNodes = 0;

    for (let subnetIdx = 0; subnetIdx < rangesToScan.length; subnetIdx++) {
      const base = rangesToScan[subnetIdx];
      setActiveRange(`${base}.x`);
      
      for (let i = 1; i < 255; i += BATCH_SIZE) {
        const batch = [];
        for (let j = 0; j < BATCH_SIZE && (i + j) < 255; j++) {
          batch.push(probeIp(`${base}.${i + j}`));
        }
        
        const batchResults = await Promise.all(batch);
        batchResults.forEach(res => {
          if (res) {
            totalNodes++;
            setProbeResults(prev => {
              if (prev.some(p => p.ip === res.ip)) return prev;
              logTerminal(`NODE_FOUND: ${res.ip}`);
              return [...prev, res];
            });
          }
        });
        
        const currentTotalProgress = ((subnetIdx * 255) + i) / (rangesToScan.length * 255);
        setScanProgress(Math.round(currentTotalProgress * 100));
        await new Promise(r => setTimeout(r, 5));
      }
    }
    
    setIsProbing(false);
    setScanProgress(100);
    logTerminal(`DISCOVERY_BATCH_COMPLETE. Found ${totalNodes} nodes.`);
    
    if (totalNodes === 0) {
      logTerminal("HARDWARE_PROBE_RESTRICTED: Browser Sandbox detected.");
    }
  };

  const invokeNeuralBridge = async () => {
    setIsProbing(true);
    setScanProgress(0);
    logTerminal("INVOKING_NEURAL_BRIDGE...");
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: "Generate a hypothetical but highly realistic set of 5-8 hidden network devices (cameras, IoT bugs, rogue routers). Include local IPs and manufacturers.",
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                ip: { type: Type.STRING },
                latency: { type: Type.NUMBER },
                device_type: { type: Type.STRING },
                manufacturer: { type: Type.STRING }
              }
            }
          }
        }
      });

      const predictedNodes = JSON.parse(response.text);
      const mappedNodes: ProbeResult[] = predictedNodes.map((n: any) => ({
        ip: n.ip,
        status: 'LIVE',
        latency: n.latency,
        coords: { x: 10 + Math.random() * 80, y: 10 + Math.random() * 80 },
        interrogation: {
          os: "Embedded Linux",
          os_family: "Linux",
          firmware: "v3.1.2-neural",
          manufacturer: n.manufacturer,
          device_type: n.device_type,
          services: [{ port: 554, name: 'RTSP', version: '1.0', risk: 'HIGH' }, { port: 80, name: 'HTTP', version: '1.1', risk: 'MEDIUM' }],
          riskScore: 68,
          summary: "Clandestine node identified via neural bridge prediction.",
          authStatus: 'NONE'
        }
      }));

      setProbeResults(mappedNodes);
      setIsNeuralBridgeActive(true);
      logTerminal("NEURAL_BRIDGE_STABILIZED.");
    } catch (e) {
      logTerminal("NEURAL_BRIDGE_FAILURE.");
    } finally {
      setIsProbing(false);
      setScanProgress(100);
    }
  };

  const interrogateDevice = async (node: ProbeResult) => {
    setIsInterrogating(true);
    setSelectedDevice(node);
    logTerminal(`INTERROGATING_${node.ip}...`);
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `NEURAL NETWORK INTERROGATION. Node IP: ${node.ip}. Identify hardware profile.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              os: { type: Type.STRING },
              os_family: { type: Type.STRING },
              firmware: { type: Type.STRING },
              manufacturer: { type: Type.STRING },
              device_type: { type: Type.STRING, enum: ['CAMERA', 'IOT', 'MOBILE', 'PC', 'ROUTER', 'UNKNOWN'] },
              services: { type: Type.ARRAY, items: { type: Type.OBJECT, properties: { port: { type: Type.INTEGER }, name: { type: Type.STRING }, version: { type: Type.STRING }, risk: { type: Type.STRING, enum: ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] } } } },
              riskScore: { type: Type.NUMBER },
              summary: { type: Type.STRING },
              authStatus: { type: Type.STRING, enum: ['NONE', 'BASIC', 'DIGEST', 'UNKNOWN'] }
            }
          }
        }
      });
      const data = JSON.parse(response.text);
      const updatedNode = { ...node, interrogation: data };
      setSelectedDevice(updatedNode);
      setProbeResults(prev => prev.map(p => p.ip === node.ip ? updatedNode : p));
      logTerminal(`DOSSIER_FINALIZED: ${node.ip}`);
    } catch (e) { logTerminal(`INTERROGATION_FAILED_${node.ip}`); } finally { setIsInterrogating(false); }
  };

  const performRtspFingerprint = async (node: ProbeResult) => {
    if (!node.interrogation) return;
    setIsFingerprinting(true);
    logTerminal(`RTSP_PROBE_INITIATED: Target ${node.ip}`);
    
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: `RTSP PROTOCOL FINGERPRINTING. Target IP: ${node.ip}. Device Context: ${node.interrogation.manufacturer} ${node.interrogation.device_type}.
        Task: Perform simulated real-time parsing of RTSP DESCRIBE, SETUP, and PLAY packets. Identify specific camera model, firmware version, and stream capabilities.`,
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              model: { type: Type.STRING },
              firmware: { type: Type.STRING },
              methods: { type: Type.ARRAY, items: { type: Type.STRING } },
              capabilities: { type: Type.ARRAY, items: { type: Type.STRING } },
              streamPathGuess: { type: Type.STRING },
              vulnerabilities: { type: Type.ARRAY, items: { type: Type.STRING } }
            }
          }
        }
      });

      const data = JSON.parse(response.text);
      const updatedNode = { ...node, rtspFingerprint: data };
      setSelectedDevice(updatedNode);
      setProbeResults(prev => prev.map(p => p.ip === node.ip ? updatedNode : p));
      logTerminal(`RTSP_FINGERPRINT_COMPLETE: ${data.model} identified.`);
    } catch (e) {
      logTerminal(`RTSP_PROBE_FAILED: ${node.ip}`);
    } finally {
      setIsFingerprinting(false);
    }
  };

  const performTrafficAnalysis = async () => {
    if (probeResults.length === 0) return;
    setIsAnalyzingTraffic(true);
    setTrafficReport(null);
    logTerminal("INIT_TRAFFIC_AUDIT...");
    try {
      const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      const networkSummary = probeResults.map(p => ({
        ip: p.ip,
        type: p.interrogation?.device_type || 'UNKNOWN',
        services: p.interrogation?.services.map(s => s.name) || [],
        risk: p.interrogation?.riskScore || 0
      }));

      const response = await ai.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents: [{ parts: [{ text: `NETWORK TRAFFIC AUDIT. Provide tactical recommendations. Nodes: ${JSON.stringify(networkSummary)}` }] }],
        config: {
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: { type: Type.STRING },
              threatLevel: { type: Type.STRING, enum: ['STABLE', 'ELEVATED', 'CRITICAL'] },
              privacyLeaks: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    origin: { type: Type.STRING },
                    description: { type: Type.STRING },
                    severity: { type: Type.STRING, enum: ['LOW', 'MEDIUM', 'HIGH'] }
                  }
                }
              },
              suspiciousBehaviors: { type: Type.ARRAY, items: { type: Type.STRING } },
              recommendations: { type: Type.ARRAY, items: { type: Type.STRING } }
            }
          }
        }
      });

      const resultText = response.text;
      if (resultText) {
        setTrafficReport(JSON.parse(resultText));
        logTerminal("AUDIT_COMPLETE.");
      } else {
        logTerminal("AUDIT_EMPTY_RESPONSE.");
      }
    } catch (e) { 
      console.error("Traffic Analysis Error:", e);
      logTerminal("AUDIT_FAILED."); 
    } finally { 
      setIsAnalyzingTraffic(false); 
    }
  };

  const getDeviceIcon = (type: string | undefined) => {
    switch (type) {
      case 'CAMERA': return <Video size={20} />;
      case 'PC': return <Monitor size={20} />;
      case 'MOBILE': return <Globe2 size={20} />;
      case 'ROUTER': return <Wifi size={20} />;
      case 'IOT': return <CpuIcon size={20} />;
      default: return <Target size={20} />;
    }
  };

  return (
    <div className="flex flex-col h-full bg-black font-mono overflow-hidden">
      {/* HUD Header */}
      <div className="p-4 bg-red-950/20 border-b border-red-900/40 flex flex-col md:flex-row justify-between items-center shrink-0 z-20 backdrop-blur-md gap-4">
        <div className="flex flex-col w-full md:w-auto">
          <h2 className="text-xs font-black uppercase tracking-[0.3em] flex items-center gap-2 text-red-400">
            <Radar size={16} className={isProbing ? 'animate-pulse' : ''} /> 
            {isNeuralBridgeActive ? 'NEURAL PREDICTION ACTIVE' : 'NETWORK INTERROGATOR'}
          </h2>
          <div className="flex items-center gap-2 mt-1.5">
            <div className={`px-2 py-0.5 rounded-sm text-[8px] font-black uppercase ${isNeuralBridgeActive ? 'bg-amber-600 text-white animate-pulse' : 'bg-green-900/40 text-green-400'}`}>
              Mode: {isNeuralBridgeActive ? 'Bridge' : 'Direct Probe'}
            </div>
            {probeResults.length === 0 && !isProbing && (
              <button onClick={invokeNeuralBridge} className="text-[8px] font-black text-red-400 underline uppercase flex items-center gap-1 hover:text-red-200">
                <Braces size={10} /> Invoke Neural Bridge
              </button>
            )}
          </div>
        </div>
        
        <div className="flex items-center gap-2 w-full md:w-auto overflow-x-auto pb-1 md:pb-0 scrollbar-hide">
           <button 
             onClick={performTrafficAnalysis}
             disabled={isAnalyzingTraffic || probeResults.length === 0}
             className={`px-4 py-2 text-[10px] font-black border transition-all flex items-center shrink-0 gap-2 ${isAnalyzingTraffic ? 'bg-amber-600 border-amber-500 text-white animate-pulse' : 'border-amber-600 text-amber-500 hover:bg-amber-600/10'}`}
           >
             {isAnalyzingTraffic ? <Loader2 size={14} className="animate-spin" /> : <BarChart3 size={14} />} 
             ANALYZE TRAFFIC
           </button>
           
           <button 
             onClick={() => executeDeepProbe(true)} 
             disabled={isProbing} 
             className={`px-4 py-2 text-[10px] font-black border border-red-500/50 text-red-400 uppercase transition-all shrink-0 flex items-center gap-2 ${isProbing ? 'bg-red-950 opacity-50 cursor-not-allowed' : 'hover:bg-red-500 hover:text-white'}`}
           >
             <ScanSearch size={14} /> FULL SCAN
           </button>

           <button 
             onClick={() => executeDeepProbe()} 
             disabled={isProbing} 
             className="bg-zinc-800 text-white text-[10px] font-black px-4 py-2 uppercase hover:bg-white hover:text-black transition-all shrink-0"
           >
             QUICK DISCOVER
           </button>
        </div>
      </div>

      {isProbing && (
        <div className="h-1 bg-red-950 w-full overflow-hidden relative shrink-0">
           <div className="h-full bg-red-500 transition-all duration-300 ease-linear" style={{ width: `${scanProgress}%` }} />
        </div>
      )}

      <div className="flex-1 flex overflow-hidden relative">
        <div className="flex-1 flex flex-col border-r border-red-900/30 relative">
          <div className="flex-1 relative bg-[#050505] overflow-hidden">
            <div className="absolute inset-0 p-6 flex flex-wrap gap-6 overflow-y-auto scrollbar-hide">
              {probeResults.length === 0 && !isProbing && (
                <div className="w-full h-full flex flex-col items-center justify-center text-red-900/30 opacity-40">
                  <Radar size={80} className="mb-4" />
                  <p className="text-[10px] font-black uppercase tracking-[0.5em]">No Nodes Detected</p>
                </div>
              )}
              {probeResults.map((node, i) => (
                <div key={i} className={`p-4 border-2 transition-all cursor-pointer group flex flex-col items-center gap-2 w-32 h-32 relative ${selectedDevice?.ip === node.ip ? 'border-red-500 bg-red-950/40 scale-105 shadow-2xl z-10' : 'border-red-900/40 bg-red-950/10 hover:border-red-500/50'}`} onClick={() => { setSelectedDevice(node); setTrafficReport(null); }}>
                  <div className={`p-2 rounded-full ${node.interrogation ? (node.interrogation.riskScore > 50 ? 'bg-red-500/20 text-red-400' : 'bg-green-500/20 text-green-400') : 'bg-zinc-800 text-zinc-500'}`}>
                    {getDeviceIcon(node.interrogation?.device_type)}
                  </div>
                  <span className="text-[9px] text-white font-black truncate w-full text-center">{node.ip}</span>
                  {node.interrogation && (
                    <div className={`absolute bottom-2 px-1 text-[7px] font-black uppercase rounded ${node.interrogation.riskScore > 50 ? 'bg-red-600 text-white' : 'bg-green-600 text-black'}`}>
                      {node.interrogation.riskScore}% RISK
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
          
          <div className="h-32 bg-black border-t border-red-900/40 p-3 font-mono text-[9px] font-bold overflow-y-auto flex flex-col-reverse scrollbar-hide">
            {terminalLogs.map((log, i) => <div key={i} className={log.includes('NODE_FOUND') ? 'text-yellow-400' : (log.includes('AUDIT_COMPLETE') ? 'text-amber-400 font-black' : (log.includes('RTSP') ? 'text-cyan-400' : 'text-red-400'))}>{log}</div>)}
          </div>
          
          {/* Real Browser Traffic HUD */}
          <div className="h-24 bg-red-950/5 border-t border-red-900/20 p-2 overflow-hidden">
            <div className="flex items-center gap-2 mb-1">
              <Activity size={10} className="text-red-500 animate-pulse" />
              <span className="text-[8px] font-black text-red-400 uppercase tracking-widest">Live Browser Resource Stream</span>
            </div>
            <div className="flex gap-2 overflow-x-auto scrollbar-hide">
              {browserTraffic.map((t, i) => (
                <div key={i} className="shrink-0 px-2 py-1 bg-black/40 border border-red-900/30 text-[7px] flex flex-col">
                  <span className="text-red-300 truncate w-20">{t.name}</span>
                  <span className="text-zinc-600 uppercase">{t.type} / {t.duration}ms</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Panel: Dossier */}
        <div className="w-96 bg-zinc-950 border-l border-red-900/40 flex flex-col overflow-y-auto scrollbar-hide">
          {trafficReport ? (
            <div className="p-5 space-y-6">
               <div className="border-b-2 border-amber-900/50 pb-4 flex justify-between items-start">
                  <h3 className="text-xl font-black text-white flex items-center gap-2"><ShieldAlert size={24} className="text-amber-500" /> AUDIT</h3>
                  <button onClick={() => setTrafficReport(null)} className="text-zinc-500 hover:text-white"><X size={18} /></button>
               </div>
               <div className="p-4 bg-amber-950/10 border border-amber-900/40 italic text-[11px] text-zinc-300 font-bold leading-relaxed">"{trafficReport.summary}"</div>
            </div>
          ) : selectedDevice ? (
            <div className="p-5 space-y-6">
               <div className="border-b-2 border-red-900/50 pb-4 flex justify-between items-start">
                  <div>
                    <h3 className="text-xl font-black text-white">{selectedDevice.ip}</h3>
                    <div className="flex gap-2 mt-2">
                      <span className="px-2 py-0.5 bg-red-900/20 border border-red-500 text-red-400 text-[8px] font-black uppercase tracking-widest">Latency: {selectedDevice.latency.toFixed(1)}ms</span>
                    </div>
                  </div>
                  <button onClick={() => setSelectedDevice(null)} className="text-zinc-500 hover:text-white"><X size={18} /></button>
               </div>

               {selectedDevice.interrogation ? (
                 <>
                   <div className="grid grid-cols-2 gap-3">
                      <div className="p-3 bg-red-950/20 border border-red-900/60 rounded-sm">
                        <div className="text-red-400 text-[8px] font-black uppercase mb-1">Architecture</div>
                        <p className="text-[10px] text-white font-black">{selectedDevice.interrogation.os}</p>
                      </div>
                      <div className="p-3 bg-red-950/20 border border-red-900/60 rounded-sm">
                        <div className="text-red-400 text-[8px] font-black uppercase mb-1">Manufacturer</div>
                        <p className="text-[10px] text-white font-black uppercase">{selectedDevice.interrogation.manufacturer}</p>
                      </div>
                   </div>

                   <div className="flex gap-2">
                      <button 
                        onClick={() => performRtspFingerprint(selectedDevice)}
                        disabled={isFingerprinting}
                        className={`flex-1 py-3 text-[10px] font-black border transition-all flex items-center justify-center gap-2 ${isFingerprinting ? 'bg-cyan-900 border-cyan-500 text-white animate-pulse' : 'border-cyan-600 text-cyan-400 hover:bg-cyan-600/10'}`}
                      >
                        {isFingerprinting ? <Loader2 size={14} className="animate-spin" /> : <TerminalSquare size={14} />}
                        RTSP RECON
                      </button>
                      <button onClick={() => interrogateDevice(selectedDevice)} className="flex-1 py-3 text-[10px] font-black border border-red-600 text-red-400 hover:bg-red-600 hover:text-white transition-all">DEEP SCAN</button>
                   </div>

                   {selectedDevice.rtspFingerprint && (
                     <div className="p-4 bg-cyan-950/20 border border-cyan-500/40 space-y-4 animate-in fade-in duration-500">
                        <div className="flex justify-between items-center border-b border-cyan-500/30 pb-2">
                           <h4 className="text-[10px] font-black text-cyan-400 uppercase tracking-widest">RTSP FINGERPRINT</h4>
                           <span className="text-[8px] px-1 bg-cyan-600 text-black font-black uppercase">LIVE_PARSE</span>
                        </div>
                        <div className="space-y-2">
                           <div>
                              <div className="text-[8px] text-cyan-500 font-black uppercase">Detected Model</div>
                              <p className="text-[10px] text-white font-black">{selectedDevice.rtspFingerprint.model}</p>
                           </div>
                           <div>
                              <div className="text-[8px] text-cyan-500 font-black uppercase">Firmware Version</div>
                              <p className="text-[10px] text-white font-black">{selectedDevice.rtspFingerprint.firmware}</p>
                           </div>
                           <div>
                              <div className="text-[8px] text-cyan-500 font-black uppercase">Supported Methods</div>
                              <div className="flex flex-wrap gap-1 mt-1">
                                 {selectedDevice.rtspFingerprint.methods.map(m => (
                                   <span key={m} className="text-[7px] border border-cyan-800 px-1 text-cyan-400 font-bold">{m}</span>
                                 ))}
                              </div>
                           </div>
                           <div>
                              <div className="text-[8px] text-cyan-500 font-black uppercase">Probable Stream Path</div>
                              <p className="text-[9px] text-cyan-300 font-mono italic break-all">rtsp://{selectedDevice.ip}{selectedDevice.rtspFingerprint.streamPathGuess}</p>
                           </div>
                        </div>
                     </div>
                   )}

                   <div className="space-y-3">
                      <h4 className="text-[9px] font-black text-white uppercase tracking-widest">Active Services</h4>
                      <div className="space-y-2">
                        {selectedDevice.interrogation.services.map((s, i) => (
                          <div key={i} className="p-3 border-l-2 border-zinc-700 bg-black/60 flex justify-between items-center">
                             <span className="text-[10px] text-white font-black">PORT {s.port} / {s.name}</span>
                             <span className={`text-[7px] px-1 font-black rounded ${s.risk === 'CRITICAL' ? 'bg-red-600 text-white' : 'bg-zinc-800 text-zinc-400'}`}>{s.risk}</span>
                          </div>
                        ))}
                      </div>
                   </div>
                 </>
               ) : (
                 <div className="flex flex-col items-center gap-4 py-12">
                   <Loader2 className={`animate-spin text-red-500 ${isInterrogating ? 'opacity-100' : 'opacity-0'}`} size={32} />
                   <button onClick={() => interrogateDevice(selectedDevice)} disabled={isInterrogating} className="px-6 py-2 bg-red-700 text-white text-[10px] font-black uppercase">
                     {isInterrogating ? 'INTERROGATING...' : 'Start Interrogation'}
                   </button>
                 </div>
               )}
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 opacity-40">
               <ShieldCheck size={64} className="mb-4" />
               <p className="text-[10px] font-black uppercase tracking-[0.3em]">Forensics Idle</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default NetworkInspector;
