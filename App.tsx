
import React, { useState } from 'react';
import VisualScanner from './components/VisualScanner';
import AudioAnalyzer from './components/AudioAnalyzer';
import NetworkInspector from './components/NetworkInspector';
import AIInspector from './components/AIInspector';
import { ScanType } from './types';
import { ShieldAlert, Radio, Camera, Network, Info } from 'lucide-react';

const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<ScanType>('VISUAL');

  return (
    <div className="min-h-screen flex flex-col max-w-4xl mx-auto border-x border-green-900/30">
      {/* Header */}
      <header className="p-4 border-b border-green-900/50 bg-black/80 sticky top-0 z-50 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <ShieldAlert className="text-red-500 w-8 h-8 animate-pulse" />
          <div>
            <h1 className="text-xl font-bold tracking-tighter uppercase italic text-green-400">SpyGuard <span className="text-white">Pro</span></h1>
            <p className="text-[10px] text-green-400 opacity-90 uppercase font-bold">Counter-Surveillance Operational Suite</p>
          </div>
        </div>
        <div className="hidden md:flex flex-col text-right">
          <p className="text-[10px] text-green-300 font-mono">ENCRYPTION: AES-256-GCM</p>
          <p className="text-[10px] text-green-300 font-mono">STATUS: ACTIVE SCANNING</p>
        </div>
      </header>

      {/* Main Viewport */}
      <main className="flex-1 relative overflow-hidden flex flex-col">
        <div className="flex-1 overflow-y-auto">
          {activeTab === 'VISUAL' && <VisualScanner />}
          {activeTab === 'AUDIO' && <AudioAnalyzer />}
          {activeTab === 'NETWORK' && <NetworkInspector />}
          {activeTab === 'AI_INSPECTOR' && <AIInspector />}
        </div>
      </main>

      {/* Navigation */}
      <nav className="bg-black/95 border-t border-green-900/50 p-2 sticky bottom-0 z-50">
        <div className="flex justify-around items-center">
          <NavButton 
            active={activeTab === 'VISUAL'} 
            onClick={() => setActiveTab('VISUAL')} 
            icon={<Camera size={20} />} 
            label="Visual" 
          />
          <NavButton 
            active={activeTab === 'AUDIO'} 
            onClick={() => setActiveTab('AUDIO')} 
            icon={<Radio size={20} />} 
            label="Acoustic" 
          />
          <NavButton 
            active={activeTab === 'NETWORK'} 
            onClick={() => setActiveTab('NETWORK')} 
            icon={<Network size={20} />} 
            label="Network" 
          />
          <NavButton 
            active={activeTab === 'AI_INSPECTOR'} 
            onClick={() => setActiveTab('AI_INSPECTOR')} 
            icon={<Info size={20} />} 
            label="AI Analyser" 
          />
        </div>
      </nav>

      <footer className="p-2 text-[9px] text-center text-green-600 font-bold uppercase tracking-widest bg-black">
        Authorized use only. Interference with private surveillance is subject to local laws.
      </footer>
    </div>
  );
};

interface NavButtonProps {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}

const NavButton: React.FC<NavButtonProps> = ({ active, onClick, icon, label }) => (
  <button
    onClick={onClick}
    className={`flex flex-col items-center gap-1 p-2 transition-all duration-300 ${
      active ? 'text-green-300 scale-110' : 'text-green-700 hover:text-green-400'
    }`}
  >
    <div className={`p-2 rounded-lg ${active ? 'bg-green-400/20 shadow-[0_0_20px_rgba(0,255,65,0.3)]' : ''}`}>
      {icon}
    </div>
    <span className={`text-[10px] font-black uppercase tracking-tighter ${active ? 'text-green-300' : 'text-green-600'}`}>{label}</span>
  </button>
);

export default App;
