
export type ScanType = 'VISUAL' | 'AUDIO' | 'NETWORK' | 'AI_INSPECTOR';

export interface DevicePort {
  port: number;
  service: string;
  status: 'OPEN' | 'CLOSED' | 'FILTERED';
}

export interface DeviceInfo {
  id: string;
  ip: string;
  mac: string;
  vendor: string;
  risk: 'Low' | 'Medium' | 'High';
  suspicious_factors: string[];
  ports?: DevicePort[];
  vulnerabilities?: string[];
}

export interface AIAnalysisResult {
  detected: boolean;
  confidence: number;
  type: string;
  explanation: string;
  recommendation: string;
}
