"use client";

import { useState, useCallback, useMemo } from "react";
import Papa from "papaparse";
import JSZip from "jszip";

// Types
interface AircraftRecord {
  n_number: string;
  "Contact ID": string;
  brand: string;
  model: string;
  category: string;
}

interface FranchiseRecord {
  contact_id: string;
  registration: string;
  [key: string]: string;
}

interface MasterRecord {
  "Contact ID": string;
  [key: string]: string;
}

interface ProcessedContact {
  contact_id: string;
  // Primary aircraft (most flights TO ASSIGNED FRANCHISE)
  registration: string;
  flight_count: number;
  airports: string;
  brand: string;
  model: string;
  category: string;
  // Aggregated data
  total_flights: number;
  total_aircraft: number;
  all_registrations: string;
  all_aircraft_details: string;
  masterData: Record<string, string>;
  originalFranchises: string[];
  franchiseFlightCounts: Map<string, number>; // Track flights per franchise for assignment
  franchiseAircraftData: Map<string, { registration: string; flight_count: number; airports: string; brand: string; model: string; category: string }[]>; // Aircraft data per franchise
  assignedFranchise: string;
}

interface FranchiseData {
  name: string;
  fileName: string;
  contacts: ProcessedContact[];
}

type AppStep = "upload" | "processing" | "review" | "export";

// Brand normalization mapping - maps product line names to actual manufacturers
// and returns both the normalized brand and updated model
const BRAND_MAPPING: Record<string, string> = {
  // Cessna products
  'CITATION': 'CESSNA',
  'CARAVAN': 'CESSNA',
  'CONQUEST': 'CESSNA',
  'MUSTANG': 'CESSNA',
  
  // Bombardier products
  'CHALLENGER': 'BOMBARDIER',
  'LEARJET': 'BOMBARDIER',
  'GLOBAL': 'BOMBARDIER',
  
  // Beechcraft products
  'KING AIR': 'BEECHCRAFT',
  'BARON': 'BEECHCRAFT',
  'BONANZA': 'BEECHCRAFT',
  'PREMIER': 'BEECHCRAFT',
  'HAWKER': 'BEECHCRAFT',
  'BEECHJET': 'BEECHCRAFT',
  
  // Dassault products
  'FALCON': 'DASSAULT',
  
  // Piper products
  'CHEYENNE': 'PIPER',
  'MERIDIAN': 'PIPER',
  'MIRAGE': 'PIPER',
  'MALIBU': 'PIPER',
  'MALIBU JETPROP': 'PIPER',
  'MATRIX': 'PIPER',
  'M350': 'PIPER',
  'M500': 'PIPER',
  'M600': 'PIPER',
  'M600 SLS': 'PIPER',
  
  // Piaggio products
  'AVANTI': 'PIAGGIO',
  
  // IAI products
  'WESTWIND': 'IAI',
  'ASTRA': 'IAI',
  
  // Daher products (TBM is often listed as SOCATA)
  'SOCATA': 'DAHER',
  'TBM': 'DAHER',
  
  // Bell helicopters - model names that appear as brands
  'B-3 JETRANGER III': 'BELL',
  'B JETRANGER II': 'BELL',
  'A JETRANGER': 'BELL',
  'JET RANGER X': 'BELL',
  'L-3 LONGRANGER': 'BELL',
  'L-4 LONGRANGER IV': 'BELL',
  'L-1 LONGRANGER II': 'BELL',
  'LT TWINRANGER': 'BELL',
  'GLOBALRANGER': 'BELL',
  
  // Airbus helicopters
  'EUROCOPTER': 'AIRBUS',
  'H125': 'AIRBUS',
  'H135': 'AIRBUS',
  'H145': 'AIRBUS',
  'H120': 'AIRBUS',
  'EC-145': 'AIRBUS',
  'EC-155B': 'AIRBUS',
  'EC-135P2': 'AIRBUS',
  'EC-130B-4 ECUREUIL': 'AIRBUS',
  'AS-350B-3 ECUREUIL': 'AIRBUS',
  'AS-350B-2 ECUREUIL': 'AIRBUS',
  'AS-355F-1 ECUREUIL': 'AIRBUS',
  'AS-365N-2 DAUPHIN 2': 'AIRBUS',
  'AS-365N DAUPHIN 2': 'AIRBUS',
  'BK-117C-1': 'AIRBUS',
  
  // Leonardo helicopters
  'A109E POWER': 'LEONARDO',
  'A109SP GRANDNEW': 'LEONARDO',
  'AW139': 'LEONARDO',
  'AW119KX': 'LEONARDO',
  
  // Mitsubishi
  'MU-2P': 'MITSUBISHI',
  'MU-2N': 'MITSUBISHI',
  'MU-2F': 'MITSUBISHI',
  
  // Eclipse
  'EA500': 'ECLIPSE',
};

// Normalize brand and update model accordingly
const normalizeBrand = (rawBrand: string, rawModel: string): { brand: string; model: string } => {
  const upperBrand = (rawBrand || '').toUpperCase().trim();
  const cleanModel = (rawModel || '').trim();
  
  if (BRAND_MAPPING[upperBrand]) {
    // Brand needs normalization - prepend original brand to model
    return {
      brand: BRAND_MAPPING[upperBrand],
      model: cleanModel ? `${upperBrand} ${cleanModel}` : upperBrand
    };
  }
  
  // No mapping needed
  return { brand: rawBrand || '', model: cleanModel };
};

// Blender Animation Component
function BlenderAnimation({ progress, statusText }: { progress: number; statusText: string }) {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] gap-8">
      {/* Blender Container with Vibration */}
      <div className="relative animate-[vibrate_0.1s_linear_infinite]">
        <svg
          width="200"
          height="280"
          viewBox="0 0 200 280"
          className="drop-shadow-2xl"
        >
          {/* Blender Base */}
          <ellipse cx="100" cy="265" rx="70" ry="12" fill="#1a1a2e" />
          <rect x="40" y="220" width="120" height="50" rx="8" fill="#16213e" />
          <rect x="45" y="225" width="110" height="40" rx="6" fill="#0f3460" />
          
          {/* Speed buttons */}
          <circle cx="65" cy="245" r="8" fill="#e94560" className="animate-pulse" />
          <circle cx="100" cy="245" r="8" fill="#533483" />
          <circle cx="135" cy="245" r="8" fill="#533483" />
          
          {/* Blender Jar */}
          <path
            d="M55 220 L45 80 Q45 60 65 60 L135 60 Q155 60 155 80 L145 220"
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="4"
          />
          <path
            d="M55 220 L45 80 Q45 60 65 60 L135 60 Q155 60 155 80 L145 220 Z"
            fill="rgba(226, 232, 240, 0.15)"
          />
          
          {/* Liquid inside - animated */}
          <g className="animate-[slosh_0.5s_ease-in-out_infinite]">
            <path
              d="M58 215 L50 120 Q52 110 70 110 L130 110 Q148 110 150 120 L142 215 Z"
              fill="url(#liquidGradient)"
            />
            {/* Bubbles */}
            <circle cx="80" cy="180" r="4" fill="rgba(255,255,255,0.4)" className="animate-[bubble1_1s_ease-in-out_infinite]" />
            <circle cx="110" cy="160" r="3" fill="rgba(255,255,255,0.3)" className="animate-[bubble2_0.8s_ease-in-out_infinite]" />
            <circle cx="95" cy="190" r="5" fill="rgba(255,255,255,0.35)" className="animate-[bubble3_1.2s_ease-in-out_infinite]" />
            <circle cx="120" cy="175" r="3" fill="rgba(255,255,255,0.4)" className="animate-[bubble1_0.9s_ease-in-out_infinite]" />
            <circle cx="75" cy="150" r="4" fill="rgba(255,255,255,0.3)" className="animate-[bubble2_1.1s_ease-in-out_infinite]" />
          </g>
          
          {/* Blender Lid */}
          <ellipse cx="100" cy="60" rx="50" ry="10" fill="#1a1a2e" />
          <rect x="90" y="30" width="20" height="35" rx="4" fill="#16213e" />
          <rect x="85" y="20" width="30" height="15" rx="4" fill="#0f3460" />
          
          {/* Spinning blade glow */}
          <ellipse 
            cx="100" 
            cy="200" 
            rx="25" 
            ry="8" 
            fill="url(#bladeGlow)"
            className="animate-[spin_0.2s_linear_infinite] origin-center"
          />
          
          {/* Gradients */}
          <defs>
            <linearGradient id="liquidGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#e94560" stopOpacity="0.8" />
              <stop offset="50%" stopColor="#533483" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#0f3460" stopOpacity="0.95" />
            </linearGradient>
            <radialGradient id="bladeGlow">
              <stop offset="0%" stopColor="#e94560" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#e94560" stopOpacity="0" />
            </radialGradient>
          </defs>
        </svg>
      </div>
      
      {/* Status Text */}
      <div className="text-center space-y-4">
        <h2 className="text-2xl font-bold text-white tracking-wide">
          Blending Your Data...
        </h2>
        <p className="text-[#e94560] font-mono text-lg">{statusText}</p>
        
        {/* Progress Bar */}
        <div className="w-80 h-3 bg-[#16213e] rounded-full overflow-hidden">
          <div 
            className="h-full bg-gradient-to-r from-[#e94560] via-[#533483] to-[#e94560] transition-all duration-300 ease-out animate-[shimmer_1s_linear_infinite]"
            style={{ 
              width: `${progress}%`,
              backgroundSize: '200% 100%',
            }}
          />
        </div>
        <p className="text-gray-400 text-sm">{Math.round(progress)}% complete</p>
      </div>
    </div>
  );
}

// File Upload Component
function FileUpload({ 
  label, 
  description, 
  accept, 
  onUpload, 
  uploaded,
  multiple = false,
  fileCount = 0
}: { 
  label: string; 
  description: string; 
  accept: string; 
  onUpload: (files: FileList) => void;
  uploaded: boolean;
  multiple?: boolean;
  fileCount?: number;
}) {
  const [dragOver, setDragOver] = useState(false);
  
  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files.length > 0) {
      onUpload(e.dataTransfer.files);
    }
  }, [onUpload]);
  
  return (
    <div
      className={`relative border-2 border-dashed rounded-xl p-8 transition-all duration-300 cursor-pointer
        ${dragOver ? 'border-[#e94560] bg-[#e94560]/10' : uploaded ? 'border-green-500 bg-green-500/10' : 'border-[#533483] hover:border-[#e94560] bg-[#16213e]/50'}`}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onClick={() => document.getElementById(`file-${label}`)?.click()}
    >
      <input
        id={`file-${label}`}
        type="file"
        accept={accept}
        multiple={multiple}
        className="hidden"
        onChange={(e) => e.target.files && onUpload(e.target.files)}
      />
      <div className="text-center space-y-3">
        <div className={`text-4xl ${uploaded ? 'text-green-500' : 'text-[#533483]'}`}>
          {uploaded ? '✓' : '📁'}
        </div>
        <h3 className="text-lg font-semibold text-white">{label}</h3>
        <p className="text-gray-400 text-sm">{description}</p>
        {uploaded && (
          <p className="text-green-400 text-sm font-medium">
            {fileCount > 1 ? `${fileCount} files uploaded!` : 'Uploaded!'}
          </p>
        )}
      </div>
    </div>
  );
}

// Main App Component
export default function Home() {
  const [step, setStep] = useState<AppStep>("upload");
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState("");
  
  // File data
  const [aircraftData, setAircraftData] = useState<AircraftRecord[]>([]);
  const [masterData, setMasterData] = useState<MasterRecord[]>([]);
  const [franchiseFiles, setFranchiseFiles] = useState<{ name: string; data: FranchiseRecord[] }[]>([]);
  
  // Processed data
  const [franchises, setFranchises] = useState<FranchiseData[]>([]);
  const [selectedColumns, setSelectedColumns] = useState<string[]>([]);
  const [availableColumns, setAvailableColumns] = useState<string[]>([]);
  
  // UI state
  const [selectedFranchise, setSelectedFranchise] = useState<string | null>(null);
  const [reassignContact, setReassignContact] = useState<ProcessedContact | null>(null);
  
  // Sanitize string values - remove newlines, control characters, and excessive whitespace
  const sanitizeValue = (value: unknown): string => {
    if (typeof value !== 'string') return String(value ?? '');
    return value
      .replace(/[\r\n]+/g, ' ')  // Replace newlines with space
      .replace(/[\x00-\x1F\x7F]/g, '') // Remove control characters
      .replace(/\s+/g, ' ')  // Collapse multiple spaces
      .trim();
  };
  
  // Sanitize all string values in a record
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const sanitizeRecord = <T,>(record: T): T => {
    if (typeof record !== 'object' || record === null) return record;
    const sanitized: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(record as Record<string, unknown>)) {
      sanitized[key] = typeof value === 'string' ? sanitizeValue(value) : value;
    }
    return sanitized as T;
  };
  
  // Parse CSV file with sanitization
  const parseCSV = <T,>(file: File): Promise<T[]> => {
    return new Promise((resolve, reject) => {
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          // Sanitize all records
          const sanitizedData = (results.data as T[]).map(record => sanitizeRecord(record));
          resolve(sanitizedData);
        },
        error: (error) => reject(error)
      });
    });
  };
  
  // Handle aircraft reference upload
  const handleAircraftUpload = async (files: FileList) => {
    const data = await parseCSV<AircraftRecord>(files[0]);
    setAircraftData(data);
  };
  
  // Handle master list upload
  const handleMasterUpload = async (files: FileList) => {
    const data = await parseCSV<MasterRecord>(files[0]);
    setMasterData(data);
    
    // Get available columns (excluding internal/system columns)
    const cols = Object.keys(data[0] || {}).filter(col => 
      !['ZoomInfo Company ID - Internal', 'ZoomInfo Contact ID - Internal'].includes(col)
    );
    setAvailableColumns(cols);
    
    // Default selected columns
    setSelectedColumns([
      'Contact ID', 'Contact Name', 'First Name', 'Last Name', 'Email', 
      'Phone', 'Direct Phone', 'Mobile', 'Company', 'Title',
      'Mailing Street', 'Mailing City', 'Mailing State/Province', 'Mailing Zip/Postal Code'
    ].filter(c => cols.includes(c)));
  };
  
  // Handle franchise files upload
  const handleFranchiseUpload = async (files: FileList) => {
    const parsed: { name: string; data: FranchiseRecord[] }[] = [];
    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      const data = await parseCSV<FranchiseRecord>(file);
      // Extract franchise name from filename (remove extension and clean up)
      const name = file.name.replace(/\.csv$/i, '').replace(/_/g, ' ');
      parsed.push({ name, data });
    }
    setFranchiseFiles(parsed);
  };
  
  // Process all data
  const processData = async () => {
    setStep("processing");
    setProgress(0);
    setStatusText("Initializing blender...");
    
    await new Promise(r => setTimeout(r, 500));
    
    // Create lookup maps
    setStatusText("Creating aircraft lookup...");
    setProgress(10);
    const aircraftMap = new Map<string, AircraftRecord>();
    aircraftData.forEach(a => {
      const nNumber = a.n_number?.trim();
      if (nNumber) aircraftMap.set(nNumber, a);
    });
    
    await new Promise(r => setTimeout(r, 300));
    
    setStatusText("Creating master contact lookup...");
    setProgress(20);
    const masterMap = new Map<string, MasterRecord>();
    masterData.forEach(m => {
      const id = m["Contact ID"]?.trim();
      if (id) masterMap.set(id, m);
    });
    
    await new Promise(r => setTimeout(r, 300));
    
    // Process each franchise and collect all contacts
    setStatusText("Extracting contacts from franchises...");
    setProgress(30);
    
    // Create registration -> Contact ID lookup from aircraft reference
    const registrationToContactId = new Map<string, string>();
    aircraftData.forEach(a => {
      const reg = a.n_number?.trim();
      const contactId = a["Contact ID"]?.trim();
      if (reg && contactId) {
        // If multiple contact IDs for same registration, keep first (or could keep all)
        if (!registrationToContactId.has(reg)) {
          registrationToContactId.set(reg, contactId);
        }
      }
    });
    
    // Helper to normalize name for deduplication
    const normalizeName = (master: MasterRecord | undefined): string => {
      if (!master) return '';
      return (master["Contact Name"] || `${master["First Name"] || ''} ${master["Last Name"] || ''}`).trim().toLowerCase().replace(/\s+/g, ' ');
    };
    
    // Helper to normalize phone number (strip all non-digits)
    const normalizePhone = (phone: string | undefined): string => {
      if (!phone) return '';
      const digits = phone.replace(/\D/g, '');
      // Return last 10 digits to handle country codes
      return digits.length >= 10 ? digits.slice(-10) : digits;
    };
    
    // Helper to normalize email
    const normalizeEmail = (email: string | undefined): string => {
      if (!email || email === '*') return '';
      return email.trim().toLowerCase();
    };
    
    // Helper to normalize address for comparison
    const normalizeAddress = (street: string | undefined): string => {
      if (!street) return '';
      return street.trim().toLowerCase()
        // Standardize directionals
        .replace(/\bnorth\b/gi, 'n').replace(/\bsouth\b/gi, 's')
        .replace(/\beast\b/gi, 'e').replace(/\bwest\b/gi, 'w')
        .replace(/\bne\b/gi, 'ne').replace(/\bnw\b/gi, 'nw')
        .replace(/\bse\b/gi, 'se').replace(/\bsw\b/gi, 'sw')
        // Standardize street types
        .replace(/\bstreet\b/gi, 'st').replace(/\bavenue\b/gi, 'ave')
        .replace(/\bdrive\b/gi, 'dr').replace(/\broad\b/gi, 'rd')
        .replace(/\bboulevard\b/gi, 'blvd').replace(/\blane\b/gi, 'ln')
        .replace(/\bcourt\b/gi, 'ct').replace(/\bcircle\b/gi, 'cir')
        .replace(/\bplace\b/gi, 'pl').replace(/\bsuite\b/gi, 'ste')
        // Remove extra spaces, commas, periods
        .replace(/[.,]/g, '').replace(/\s+/g, ' ').trim();
    };
    
    // Multi-tier dedup key creation - uses best available identifiers
    // Priority: 1) Name+Email, 2) Name+AnyPhone, 3) Name+NormalizedAddress, 4) Name only
    const createDedupKey = (master: MasterRecord | undefined): string => {
      if (!master) return '';
      
      const name = normalizeName(master);
      if (!name) return '';
      
      // Priority 1: Name + Email (most reliable)
      const email = normalizeEmail(master["Email"]);
      if (email) {
        return `email:${name}|${email}`;
      }
      
      // Priority 2: Name + Any Phone (check all phone fields, use first valid one)
      // All phone numbers normalize to same key type to handle cases where
      // the same number appears in different fields across records
      const mobile = normalizePhone(master["Mobile"]);
      const directPhone = normalizePhone(master["Direct Phone"]);
      const phone = normalizePhone(master["Phone"]);
      const anyPhone = [mobile, directPhone, phone].find(p => p && p.length >= 10);
      if (anyPhone) {
        return `phone:${name}|${anyPhone}`;
      }
      
      // Priority 3: Name + Normalized Address (handles variations like "NE" vs no directional)
      const street = normalizeAddress(master["Mailing Street"]);
      if (street) {
        return `addr:${name}|${street}`;
      }
      
      // Fallback: Just name (will merge contacts with exact same name but no other matching identifiers)
      // This may over-merge people with common names, but it's better than duplicates
      return `name:${name}`;
    };
    
    // Create a reverse lookup to find existing entries by alternative keys
    // This handles cases where one record has email and another has phone
    const dedupKeyAliases = new Map<string, string>(); // Maps alternative keys to primary key
    
    // Helper to find existing entry by any matching identifier
    const findExistingEntry = (master: MasterRecord | undefined, contactAircraftMap: Map<string, {
      contact_id: string;
      aircraft: { registration: string; flight_count: number; airports: string; brand: string; model: string; category: string }[];
      franchises: Set<string>;
      franchiseFlightCounts: Map<string, number>;
      franchiseAircraftData: Map<string, { registration: string; flight_count: number; airports: string; brand: string; model: string; category: string }[]>;
      masterData: Record<string, string>;
    }>): string | null => {
      if (!master) return null;
      
      const name = normalizeName(master);
      if (!name) return null;
      
      // Check all possible keys for this record
      const possibleKeys: string[] = [];
      
      const email = normalizeEmail(master["Email"]);
      if (email) possibleKeys.push(`email:${name}|${email}`);
      
      // Check ALL phone fields and create keys for each valid one
      // This ensures we match regardless of which phone field contains the number
      const mobile = normalizePhone(master["Mobile"]);
      const directPhone = normalizePhone(master["Direct Phone"]);
      const phone = normalizePhone(master["Phone"]);
      
      if (mobile && mobile.length >= 10) possibleKeys.push(`phone:${name}|${mobile}`);
      if (directPhone && directPhone.length >= 10) possibleKeys.push(`phone:${name}|${directPhone}`);
      if (phone && phone.length >= 10) possibleKeys.push(`phone:${name}|${phone}`);
      
      const street = normalizeAddress(master["Mailing Street"]);
      if (street) possibleKeys.push(`addr:${name}|${street}`);
      
      possibleKeys.push(`name:${name}`);
      
      // Check if any of these keys already exist or have aliases
      for (const key of possibleKeys) {
        if (contactAircraftMap.has(key)) return key;
        if (dedupKeyAliases.has(key)) return dedupKeyAliases.get(key)!;
      }
      
      return null;
    };
    
    // Helper to register all keys for an entry as aliases
    const registerKeyAliases = (primaryKey: string, master: MasterRecord | undefined) => {
      if (!master) return;
      
      const name = normalizeName(master);
      if (!name) return;
      
      const email = normalizeEmail(master["Email"]);
      if (email) dedupKeyAliases.set(`email:${name}|${email}`, primaryKey);
      
      // Register ALL phone numbers as aliases (same key type for all)
      const mobile = normalizePhone(master["Mobile"]);
      const directPhone = normalizePhone(master["Direct Phone"]);
      const phone = normalizePhone(master["Phone"]);
      
      if (mobile && mobile.length >= 10) dedupKeyAliases.set(`phone:${name}|${mobile}`, primaryKey);
      if (directPhone && directPhone.length >= 10) dedupKeyAliases.set(`phone:${name}|${directPhone}`, primaryKey);
      if (phone && phone.length >= 10) dedupKeyAliases.set(`phone:${name}|${phone}`, primaryKey);
      
      const street = normalizeAddress(master["Mailing Street"]);
      if (street) dedupKeyAliases.set(`addr:${name}|${street}`, primaryKey);
      
      dedupKeyAliases.set(`name:${name}`, primaryKey);
    };
    
    // First pass: collect all aircraft per contact per franchise
    // Use multi-tier dedup (email > phone > address > name) to merge duplicate CRM records
    const contactAircraftMap = new Map<string, {
      contact_id: string;
      aircraft: { registration: string; flight_count: number; airports: string; brand: string; model: string; category: string }[];
      franchises: Set<string>;
      franchiseFlightCounts: Map<string, number>; // Track total flights per franchise
      // Track aircraft data PER FRANCHISE for primary selection
      franchiseAircraftData: Map<string, { registration: string; flight_count: number; airports: string; brand: string; model: string; category: string }[]>;
      masterData: Record<string, string>;
    }>();
    
    for (let i = 0; i < franchiseFiles.length; i++) {
      const franchise = franchiseFiles[i];
      setStatusText(`Processing ${franchise.name}...`);
      setProgress(30 + (i / franchiseFiles.length) * 30);
      
      for (const record of franchise.data) {
        // Find the flight count column (it varies by franchise)
        const flightCountKey = Object.keys(record).find(k => 
          k.includes('num_') && k.includes('_flights')
        );
        const flightCount = flightCountKey ? parseInt(record[flightCountKey]) || 0 : 0;
        
        // Skip contacts with 0 flights
        if (flightCount === 0) continue;
        
        // Find airports column
        const airportsKey = Object.keys(record).find(k => 
          k.includes('_airports_hit')
        );
        const airports = airportsKey ? record[airportsKey] : '';
        
        const registration = record.registration?.trim();
        
        // Skip if no registration
        if (!registration) continue;
        
        // Look up Contact ID from aircraft reference (by registration)
        const contactId = registrationToContactId.get(registration) || record.contact_id?.trim();
        
        // Skip if still no contact ID
        if (!contactId) continue;
        
        // Get aircraft info
        const aircraft = aircraftMap.get(registration);
        
        // Get master data
        const master = masterMap.get(contactId);
        
        // Multi-tier dedup: first try to find existing entry by any matching identifier
        let existingKey = findExistingEntry(master, contactAircraftMap);
        let dedupKey: string;
        
        if (existingKey) {
          // Found existing entry - use that key
          dedupKey = existingKey;
        } else {
          // Create new key
          dedupKey = createDedupKey(master) || contactId;
        }
        
        // Get or create contact entry
        let contactEntry = contactAircraftMap.get(dedupKey);
        if (!contactEntry) {
          contactEntry = {
            contact_id: contactId,
            aircraft: [],
            franchises: new Set(),
            franchiseFlightCounts: new Map(),
            franchiseAircraftData: new Map(),
            masterData: master ? { ...master } : {}
          };
          contactAircraftMap.set(dedupKey, contactEntry);
          // Register all possible keys as aliases for future lookups
          registerKeyAliases(dedupKey, master);
        } else if (master && Object.keys(contactEntry.masterData).length === 0) {
          // If existing entry has no master data but this one does, use it
          contactEntry.masterData = { ...master };
          contactEntry.contact_id = contactId;
          // Also update aliases with new data
          registerKeyAliases(dedupKey, master);
        } else if (master) {
          // Existing entry already has master data, but register any NEW aliases from this record
          registerKeyAliases(dedupKey, master);
        }
        
        // Add franchise
        contactEntry.franchises.add(franchise.name);
        
        // Track flight count for this franchise
        const currentFranchiseFlights = contactEntry.franchiseFlightCounts.get(franchise.name) || 0;
        contactEntry.franchiseFlightCounts.set(franchise.name, currentFranchiseFlights + flightCount);
        
        // Track aircraft data for this specific franchise
        let franchiseAircraft = contactEntry.franchiseAircraftData.get(franchise.name);
        if (!franchiseAircraft) {
          franchiseAircraft = [];
          contactEntry.franchiseAircraftData.set(franchise.name, franchiseAircraft);
        }
        
        // Check if we already have this aircraft for this franchise
        const existingFranchiseAircraft = franchiseAircraft.find(a => a.registration === registration);
        if (existingFranchiseAircraft) {
          // Aggregate flights and airports for same aircraft in same franchise
          existingFranchiseAircraft.flight_count += flightCount;
          // Merge airports
          const existingAirports = new Set(existingFranchiseAircraft.airports.split(',').map(a => a.trim()).filter(a => a));
          airports.split(',').map(a => a.trim()).filter(a => a).forEach(a => existingAirports.add(a));
          existingFranchiseAircraft.airports = Array.from(existingAirports).join(',');
        } else {
          const rawBrand = (aircraft?.brand || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
          const rawModel = (aircraft?.model || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
          const normalized = normalizeBrand(rawBrand, rawModel);
          franchiseAircraft.push({
            registration,
            flight_count: flightCount,
            airports,
            brand: normalized.brand,
            model: normalized.model,
            category: (aircraft?.category || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
          });
        }
        
        // Also track overall aircraft (for total counts display)
        const existingAircraft = contactEntry.aircraft.find(a => a.registration === registration);
        if (existingAircraft) {
          existingAircraft.flight_count += flightCount;
          // Merge airports
          const existingAirports = new Set(existingAircraft.airports.split(',').map(a => a.trim()).filter(a => a));
          airports.split(',').map(a => a.trim()).filter(a => a).forEach(a => existingAirports.add(a));
          existingAircraft.airports = Array.from(existingAirports).join(',');
        } else {
          const rawBrand2 = (aircraft?.brand || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
          const rawModel2 = (aircraft?.model || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
          const normalized2 = normalizeBrand(rawBrand2, rawModel2);
          contactEntry.aircraft.push({
            registration,
            flight_count: flightCount,
            airports,
            brand: normalized2.brand,
            model: normalized2.model,
            category: (aircraft?.category || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim()
          });
        }
      }
      
      await new Promise(r => setTimeout(r, 100));
    }
    
    // Second pass: create ProcessedContact with primary aircraft and aggregated data
    const allContacts = new Map<string, ProcessedContact>();
    
    for (const [contactId, entry] of contactAircraftMap) {
      // Sort aircraft by flight count descending (overall)
      entry.aircraft.sort((a, b) => b.flight_count - a.flight_count);
      
      const primary = entry.aircraft[0];
      const totalFlights = entry.aircraft.reduce((sum, a) => sum + a.flight_count, 0);
      const allRegistrations = entry.aircraft.map(a => a.registration).join(', ');
      // Sanitize brand/model when building details string to catch any remaining newlines
      const allAircraftDetails = entry.aircraft.map(a => {
        const brand = (a.brand || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
        const model = (a.model || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
        return `${a.registration} (${brand} ${model})`.trim();
      }).join(', ');
      
      // Use first franchise's primary as placeholder - will be updated after assignment
      const contact: ProcessedContact = {
        contact_id: contactId,
        registration: primary.registration,
        flight_count: primary.flight_count,
        airports: primary.airports,
        brand: primary.brand,
        model: primary.model,
        category: primary.category,
        total_flights: totalFlights,
        total_aircraft: entry.aircraft.length,
        all_registrations: allRegistrations,
        all_aircraft_details: allAircraftDetails,
        masterData: entry.masterData,
        originalFranchises: Array.from(entry.franchises),
        franchiseFlightCounts: entry.franchiseFlightCounts,
        franchiseAircraftData: entry.franchiseAircraftData,
        assignedFranchise: Array.from(entry.franchises)[0] // Default to first
      };
      
      allContacts.set(contactId, contact);
    }
    
    // Now balance the distribution
    setStatusText("Balancing franchise assignments...");
    setProgress(70);
    
    const contactList = Array.from(allContacts.values());
    
    // Separate contested (multi-franchise) vs exclusive (single-franchise) contacts
    const contested = contactList.filter(c => c.originalFranchises.length > 1);
    const exclusive = contactList.filter(c => c.originalFranchises.length === 1);
    
    // Initialize franchise counts with exclusive contacts
    const franchiseCounts = new Map<string, number>();
    franchiseFiles.forEach(f => franchiseCounts.set(f.name, 0));
    exclusive.forEach(c => {
      const current = franchiseCounts.get(c.assignedFranchise) || 0;
      franchiseCounts.set(c.assignedFranchise, current + 1);
    });
    
    // MINIMUM THRESHOLD: All franchises should have at least this many contacts
    const MINIMUM_CONTACTS_PER_FRANCHISE = 250;
    
    // Assign contested contacts with minimum threshold balancing
    // Priority 1: Fill the SMALLEST lists first (furthest below minimum)
    // Priority 2: Assign by highest flight count (once all at minimum)
    contested.sort((a, b) => b.total_flights - a.total_flights); // Higher total flights first
    
    for (const contact of contested) {
      // Check if any of this contact's franchises are below the minimum
      const franchisesBelowMin = contact.originalFranchises.filter(f => 
        (franchiseCounts.get(f) || 0) < MINIMUM_CONTACTS_PER_FRANCHISE
      );
      
      let bestFranchise: string;
      
      if (franchisesBelowMin.length > 0) {
        // PRIORITY 1: Assign to the franchise FURTHEST BELOW minimum (smallest list)
        // This ensures we fill up the smallest lists first
        bestFranchise = franchisesBelowMin[0];
        let smallestCount = franchiseCounts.get(bestFranchise) || 0;
        let bestFlightCount = contact.franchiseFlightCounts.get(bestFranchise) || 0;
        
        for (const franchise of franchisesBelowMin) {
          const currentCount = franchiseCounts.get(franchise) || 0;
          const flightCount = contact.franchiseFlightCounts.get(franchise) || 0;
          
          if (currentCount < smallestCount) {
            // Smaller list wins - fill it first
            smallestCount = currentCount;
            bestFranchise = franchise;
            bestFlightCount = flightCount;
          } else if (currentCount === smallestCount && flightCount > bestFlightCount) {
            // Tiebreaker: higher flight count
            bestFlightCount = flightCount;
            bestFranchise = franchise;
          }
        }
      } else {
        // PRIORITY 2: All franchises at minimum, assign by highest flight count
        bestFranchise = contact.originalFranchises[0];
        let bestFlightCount = contact.franchiseFlightCounts.get(bestFranchise) || 0;
        
        for (const franchise of contact.originalFranchises) {
          const flightCount = contact.franchiseFlightCounts.get(franchise) || 0;
          
          if (flightCount > bestFlightCount) {
            bestFlightCount = flightCount;
            bestFranchise = franchise;
          } else if (flightCount === bestFlightCount) {
            // Tiebreaker: use the franchise with fewer contacts for balance
            const currentBestCount = franchiseCounts.get(bestFranchise) || 0;
            const thisCount = franchiseCounts.get(franchise) || 0;
            if (thisCount < currentBestCount) {
              bestFranchise = franchise;
            }
          }
        }
      }
      
      contact.assignedFranchise = bestFranchise;
      const currentCount = franchiseCounts.get(bestFranchise) || 0;
      franchiseCounts.set(bestFranchise, currentCount + 1);
    }
    
    await new Promise(r => setTimeout(r, 500));
    
    // Update primary aircraft/airports for each contact based on their ASSIGNED franchise
    // Also update totals to show ONLY aircraft/flights for the assigned franchise
    setStatusText("Updating primary aircraft data...");
    setProgress(85);
    
    for (const contact of contactList) {
      const franchiseAircraft = contact.franchiseAircraftData.get(contact.assignedFranchise);
      
      if (franchiseAircraft && franchiseAircraft.length > 0) {
        // Sort by flight count within the assigned franchise
        franchiseAircraft.sort((a, b) => b.flight_count - a.flight_count);
        const primary = franchiseAircraft[0];
        
        // Update contact's primary aircraft to reflect the assigned franchise
        contact.registration = primary.registration;
        contact.flight_count = primary.flight_count;
        contact.airports = primary.airports;
        contact.brand = primary.brand;
        contact.model = primary.model;
        contact.category = primary.category;
        
        // Update totals to show ONLY this franchise's aircraft and flights
        contact.total_aircraft = franchiseAircraft.length;
        contact.total_flights = franchiseAircraft.reduce((sum, a) => sum + a.flight_count, 0);
        contact.all_registrations = franchiseAircraft.map(a => a.registration).join(', ');
        contact.all_aircraft_details = franchiseAircraft.map(a => {
          const brand = (a.brand || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
          const model = (a.model || '').replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim();
          return `${a.registration} (${brand} ${model})`.trim();
        }).join(', ');
      }
    }
    
    // Build final franchise data structure
    setStatusText("Finalizing blend...");
    setProgress(90);
    
    const finalFranchises: FranchiseData[] = franchiseFiles.map(f => ({
      name: f.name,
      fileName: f.name.replace(/ /g, '_') + '_blended.csv',
      contacts: contactList.filter(c => c.assignedFranchise === f.name)
    }));
    
    setFranchises(finalFranchises);
    
    await new Promise(r => setTimeout(r, 500));
    
    setStatusText("Blend complete!");
    setProgress(100);
    
    await new Promise(r => setTimeout(r, 800));
    
    setStep("review");
    setSelectedFranchise(finalFranchises[0]?.name || null);
  };
  
  // Reassign a contact to a different franchise
  const handleReassign = (contact: ProcessedContact, newFranchise: string) => {
    setFranchises(prev => {
      const updated = prev.map(f => ({
        ...f,
        contacts: f.name === contact.assignedFranchise 
          ? f.contacts.filter(c => !(c.contact_id === contact.contact_id && c.registration === contact.registration))
          : f.name === newFranchise
            ? [...f.contacts, { ...contact, assignedFranchise: newFranchise }]
            : f.contacts
      }));
      return updated;
    });
    setReassignContact(null);
  };
  
  // Export single franchise
  const exportFranchise = (franchise: FranchiseData) => {
    const rows = franchise.contacts.map(c => {
      const row: Record<string, string> = {
        primary_registration: c.registration,
        primary_brand: c.brand,
        primary_model: c.model,
        primary_category: c.category,
        primary_flights: c.flight_count.toString(),
        primary_airports: c.airports,
        total_aircraft_owned: c.total_aircraft.toString(),
        total_flights: c.total_flights.toString(),
        all_registrations: c.all_registrations,
        all_aircraft_details: c.all_aircraft_details
      };
      
      selectedColumns.forEach(col => {
        row[col] = c.masterData[col] || '';
      });
      
      return row;
    });
    
    const csv = Papa.unparse(rows);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = franchise.fileName;
    a.click();
    URL.revokeObjectURL(url);
  };
  
  // Export all as ZIP
  const exportAll = async () => {
    const zip = new JSZip();
    
    franchises.forEach(franchise => {
      const rows = franchise.contacts.map(c => {
        const row: Record<string, string> = {
          primary_registration: c.registration,
          primary_brand: c.brand,
          primary_model: c.model,
          primary_category: c.category,
          primary_flights: c.flight_count.toString(),
          primary_airports: c.airports,
          total_aircraft_owned: c.total_aircraft.toString(),
          total_flights: c.total_flights.toString(),
          all_registrations: c.all_registrations,
          all_aircraft_details: c.all_aircraft_details
        };
        
        selectedColumns.forEach(col => {
          row[col] = c.masterData[col] || '';
        });
        
        return row;
      });
      
      const csv = Papa.unparse(rows);
      zip.file(franchise.fileName, csv);
    });
    
    const blob = await zip.generateAsync({ type: 'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'realclean_blended_lists.zip';
    a.click();
    URL.revokeObjectURL(url);
  };
  
  // Check if ready to process
  const canProcess = aircraftData.length > 0 && masterData.length > 0 && franchiseFiles.length > 0;
  
  // Stats
  const totalContacts = useMemo(() => 
    franchises.reduce((sum, f) => sum + f.contacts.length, 0), 
    [franchises]
  );
  
  const contestedCount = useMemo(() => 
    franchises.reduce((sum, f) => 
      sum + f.contacts.filter(c => c.originalFranchises.length > 1).length, 0
    ),
    [franchises]
  );

  return (
    <main className="min-h-screen bg-[#0a0a0f] text-white">
      {/* Custom Animations */}
      <style jsx global>{`
        @keyframes vibrate {
          0%, 100% { transform: translateX(0); }
          25% { transform: translateX(-2px); }
          75% { transform: translateX(2px); }
        }
        @keyframes slosh {
          0%, 100% { transform: skewX(0deg); }
          25% { transform: skewX(2deg); }
          75% { transform: skewX(-2deg); }
        }
        @keyframes bubble1 {
          0%, 100% { transform: translateY(0); opacity: 0.4; }
          50% { transform: translateY(-20px); opacity: 0.1; }
        }
        @keyframes bubble2 {
          0%, 100% { transform: translateY(0); opacity: 0.3; }
          50% { transform: translateY(-25px); opacity: 0.05; }
        }
        @keyframes bubble3 {
          0%, 100% { transform: translateY(0); opacity: 0.35; }
          50% { transform: translateY(-15px); opacity: 0.1; }
        }
        @keyframes shimmer {
          0% { background-position: 200% 0; }
          100% { background-position: -200% 0; }
        }
        .animate-\\[vibrate_0\\.1s_linear_infinite\\] {
          animation: vibrate 0.1s linear infinite;
        }
        .animate-\\[slosh_0\\.5s_ease-in-out_infinite\\] {
          animation: slosh 0.5s ease-in-out infinite;
        }
        .animate-\\[bubble1_1s_ease-in-out_infinite\\] {
          animation: bubble1 1s ease-in-out infinite;
        }
        .animate-\\[bubble2_0\\.8s_ease-in-out_infinite\\] {
          animation: bubble2 0.8s ease-in-out infinite;
        }
        .animate-\\[bubble3_1\\.2s_ease-in-out_infinite\\] {
          animation: bubble3 1.2s ease-in-out infinite;
        }
        .animate-\\[bubble1_0\\.9s_ease-in-out_infinite\\] {
          animation: bubble1 0.9s ease-in-out infinite;
        }
        .animate-\\[bubble2_1\\.1s_ease-in-out_infinite\\] {
          animation: bubble2 1.1s ease-in-out infinite;
        }
        .animate-\\[shimmer_1s_linear_infinite\\] {
          animation: shimmer 1s linear infinite;
        }
      `}</style>

      {/* Header */}
      <header className="border-b border-[#1a1a2e] bg-[#0f0f1a]/80 backdrop-blur-sm sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-3xl">🫧</span>
            <div>
              <h1 className="text-xl font-bold bg-gradient-to-r from-[#e94560] to-[#533483] bg-clip-text text-transparent">
                RealClean Exclusivity Blender
              </h1>
              <p className="text-xs text-gray-500">FlightRadar List Generator</p>
            </div>
          </div>
          
          {step !== "upload" && step !== "processing" && (
            <button
              onClick={() => {
                setStep("upload");
                setFranchises([]);
                setAircraftData([]);
                setMasterData([]);
                setFranchiseFiles([]);
              }}
              className="px-4 py-2 text-sm text-gray-400 hover:text-white transition-colors"
            >
              ← Start Over
            </button>
          )}
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {/* Upload Step */}
        {step === "upload" && (
          <div className="space-y-8">
            <div className="text-center space-y-2">
              <h2 className="text-3xl font-bold">Upload Your Data</h2>
              <p className="text-gray-400">Upload your reference files and franchise CSVs to begin blending</p>
            </div>
            
            <div className="grid md:grid-cols-3 gap-6">
              <FileUpload
                label="Aircraft Reference"
                description="CSV with tail numbers, brands, models, and categories"
                accept=".csv"
                onUpload={handleAircraftUpload}
                uploaded={aircraftData.length > 0}
              />
              
              <FileUpload
                label="Master Contact List"
                description="CSV with all contact details keyed by Contact ID"
                accept=".csv"
                onUpload={handleMasterUpload}
                uploaded={masterData.length > 0}
              />
              
              <FileUpload
                label="Franchise CSVs"
                description="Multiple CSVs - one per franchise location"
                accept=".csv"
                onUpload={handleFranchiseUpload}
                uploaded={franchiseFiles.length > 0}
                multiple
                fileCount={franchiseFiles.length}
              />
            </div>
            
            {/* Upload Summary */}
            {(aircraftData.length > 0 || masterData.length > 0 || franchiseFiles.length > 0) && (
              <div className="bg-[#16213e]/50 rounded-xl p-6 space-y-3">
                <h3 className="font-semibold text-lg">Upload Summary</h3>
                <div className="grid md:grid-cols-3 gap-4 text-sm">
                  <div className="flex items-center gap-2">
                    <span className={aircraftData.length > 0 ? 'text-green-400' : 'text-gray-500'}>
                      {aircraftData.length > 0 ? '✓' : '○'}
                    </span>
                    <span className="text-gray-300">
                      Aircraft Reference: {aircraftData.length.toLocaleString()} records
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={masterData.length > 0 ? 'text-green-400' : 'text-gray-500'}>
                      {masterData.length > 0 ? '✓' : '○'}
                    </span>
                    <span className="text-gray-300">
                      Master List: {masterData.length.toLocaleString()} contacts
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={franchiseFiles.length > 0 ? 'text-green-400' : 'text-gray-500'}>
                      {franchiseFiles.length > 0 ? '✓' : '○'}
                    </span>
                    <span className="text-gray-300">
                      Franchises: {franchiseFiles.length} files
                    </span>
                  </div>
                </div>
                
                {franchiseFiles.length > 0 && (
                  <div className="flex flex-wrap gap-2 mt-3">
                    {franchiseFiles.map(f => (
                      <span key={f.name} className="px-3 py-1 bg-[#533483]/30 rounded-full text-xs text-[#e94560]">
                        {f.name}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}
            
            {/* Process Button */}
            <div className="flex justify-center">
              <button
                onClick={processData}
                disabled={!canProcess}
                className={`px-8 py-4 rounded-xl font-bold text-lg transition-all duration-300 
                  ${canProcess 
                    ? 'bg-gradient-to-r from-[#e94560] to-[#533483] hover:opacity-90 hover:scale-105 shadow-lg shadow-[#e94560]/25' 
                    : 'bg-gray-700 text-gray-500 cursor-not-allowed'}`}
              >
                🫧 Start Blending
              </button>
            </div>
          </div>
        )}

        {/* Processing Step */}
        {step === "processing" && (
          <BlenderAnimation progress={progress} statusText={statusText} />
        )}

        {/* Review Step */}
        {step === "review" && (
          <div className="space-y-6">
            {/* Stats Bar */}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="bg-[#16213e] rounded-xl p-4">
                <p className="text-gray-400 text-sm">Total Contacts</p>
                <p className="text-2xl font-bold text-white">{totalContacts.toLocaleString()}</p>
              </div>
              <div className="bg-[#16213e] rounded-xl p-4">
                <p className="text-gray-400 text-sm">Franchises</p>
                <p className="text-2xl font-bold text-white">{franchises.length}</p>
              </div>
              <div className="bg-[#16213e] rounded-xl p-4">
                <p className="text-gray-400 text-sm">Contested (Rebalanced)</p>
                <p className="text-2xl font-bold text-[#e94560]">{contestedCount.toLocaleString()}</p>
              </div>
              <div className="bg-[#16213e] rounded-xl p-4">
                <p className="text-gray-400 text-sm">Avg per Franchise</p>
                <p className="text-2xl font-bold text-white">
                  {franchises.length > 0 ? Math.round(totalContacts / franchises.length).toLocaleString() : 0}
                </p>
              </div>
            </div>

            {/* Column Picker */}
            <div className="bg-[#16213e]/50 rounded-xl p-6">
              <h3 className="font-semibold mb-4 flex items-center gap-2">
                <span>📋</span> Output Columns
                <span className="text-sm text-gray-400 font-normal">
                  ({selectedColumns.length} selected)
                </span>
              </h3>
              <div className="flex flex-wrap gap-2 max-h-40 overflow-y-auto">
                {availableColumns.map(col => (
                  <button
                    key={col}
                    onClick={() => {
                      setSelectedColumns(prev => 
                        prev.includes(col) 
                          ? prev.filter(c => c !== col)
                          : [...prev, col]
                      );
                    }}
                    className={`px-3 py-1 rounded-full text-xs transition-all
                      ${selectedColumns.includes(col)
                        ? 'bg-[#e94560] text-white'
                        : 'bg-[#1a1a2e] text-gray-400 hover:text-white'}`}
                  >
                    {col}
                  </button>
                ))}
              </div>
            </div>

            {/* Franchise Tabs & Table */}
            <div className="bg-[#16213e]/30 rounded-xl overflow-hidden">
              {/* Tabs */}
              <div className="flex overflow-x-auto border-b border-[#1a1a2e]">
                {franchises.map(f => (
                  <button
                    key={f.name}
                    onClick={() => setSelectedFranchise(f.name)}
                    className={`px-6 py-4 text-sm font-medium whitespace-nowrap transition-colors
                      ${selectedFranchise === f.name
                        ? 'bg-[#1a1a2e] text-[#e94560] border-b-2 border-[#e94560]'
                        : 'text-gray-400 hover:text-white hover:bg-[#1a1a2e]/50'}`}
                  >
                    {f.name}
                    <span className="ml-2 px-2 py-0.5 bg-[#533483]/30 rounded-full text-xs">
                      {f.contacts.length}
                    </span>
                  </button>
                ))}
              </div>

              {/* Table */}
              {selectedFranchise && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-[#1a1a2e]">
                      <tr>
                        <th className="px-4 py-3 text-left text-gray-400 font-medium">Contact</th>
                        <th className="px-4 py-3 text-left text-gray-400 font-medium">Company</th>
                        <th className="px-4 py-3 text-left text-gray-400 font-medium">Primary Aircraft</th>
                        <th className="px-4 py-3 text-left text-gray-400 font-medium">Total Owned</th>
                        <th className="px-4 py-3 text-left text-gray-400 font-medium">Total Flights</th>
                        <th className="px-4 py-3 text-left text-gray-400 font-medium">Contested</th>
                        <th className="px-4 py-3 text-left text-gray-400 font-medium">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#1a1a2e]">
                      {franchises
                        .find(f => f.name === selectedFranchise)
                        ?.contacts.slice(0, 100)
                        .map((contact, idx) => (
                          <tr key={`${contact.contact_id}-${idx}`} className="hover:bg-[#1a1a2e]/50">
                            <td className="px-4 py-3">
                              <div>
                                <p className="text-white font-medium">
                                  {contact.masterData["Contact Name"] || `${contact.masterData["First Name"] || ''} ${contact.masterData["Last Name"] || ''}`.trim() || "Unknown"}
                                </p>
                                <p className="text-gray-500 text-xs">{contact.masterData["Email"] || ""}</p>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-gray-300">
                              {contact.masterData["Company"] || "—"}
                            </td>
                            <td className="px-4 py-3">
                              <div>
                                <p className="font-mono text-[#e94560]">{contact.registration}</p>
                                <p className="text-white text-xs">{contact.brand} {contact.model}</p>
                                <p className="text-gray-500 text-xs">{contact.category}</p>
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              {contact.total_aircraft > 1 ? (
                                <span className="px-2 py-1 bg-[#533483]/30 text-[#e94560] rounded text-xs font-medium">
                                  {contact.total_aircraft} aircraft
                                </span>
                              ) : (
                                <span className="text-gray-400">1</span>
                              )}
                            </td>
                            <td className="px-4 py-3 text-white font-medium">
                              {contact.total_flights}
                            </td>
                            <td className="px-4 py-3">
                              {contact.originalFranchises.length > 1 ? (
                                <span className="px-2 py-1 bg-[#e94560]/20 text-[#e94560] rounded text-xs">
                                  {contact.originalFranchises.length} locations
                                </span>
                              ) : (
                                <span className="text-gray-500">—</span>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              {contact.originalFranchises.length > 1 && (
                                <button
                                  onClick={() => setReassignContact(contact)}
                                  className="text-[#533483] hover:text-[#e94560] text-xs font-medium"
                                >
                                  Reassign
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                  
                  {(franchises.find(f => f.name === selectedFranchise)?.contacts.length || 0) > 100 && (
                    <div className="px-4 py-3 text-center text-gray-400 text-sm bg-[#1a1a2e]/50">
                      Showing 100 of {franchises.find(f => f.name === selectedFranchise)?.contacts.length.toLocaleString()} contacts
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Export Buttons */}
            <div className="flex flex-wrap gap-4 justify-center">
              <button
                onClick={exportAll}
                className="px-8 py-4 bg-gradient-to-r from-[#e94560] to-[#533483] rounded-xl font-bold hover:opacity-90 transition-opacity shadow-lg shadow-[#e94560]/25"
              >
                📦 Download All as ZIP
              </button>
              
              {selectedFranchise && (
                <button
                  onClick={() => {
                    const franchise = franchises.find(f => f.name === selectedFranchise);
                    if (franchise) exportFranchise(franchise);
                  }}
                  className="px-8 py-4 bg-[#16213e] border border-[#533483] rounded-xl font-bold hover:bg-[#1a1a2e] transition-colors"
                >
                  📄 Download {selectedFranchise} CSV
                </button>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Reassign Modal */}
      {reassignContact && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-[#16213e] rounded-xl p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-bold">Reassign Contact</h3>
            <p className="text-gray-400 text-sm">
              <span className="text-white font-medium">
                {reassignContact.masterData["Contact Name"] || "This contact"}
              </span>
              {" "}appears in {reassignContact.originalFranchises.length} franchise territories. 
              Select where to assign them:
            </p>
            
            <div className="space-y-2">
              {reassignContact.originalFranchises.map(franchise => (
                <button
                  key={franchise}
                  onClick={() => handleReassign(reassignContact, franchise)}
                  className={`w-full px-4 py-3 rounded-lg text-left transition-colors
                    ${franchise === reassignContact.assignedFranchise
                      ? 'bg-[#e94560] text-white'
                      : 'bg-[#1a1a2e] text-gray-300 hover:bg-[#533483]/30'}`}
                >
                  {franchise}
                  {franchise === reassignContact.assignedFranchise && (
                    <span className="float-right">✓ Current</span>
                  )}
                </button>
              ))}
            </div>
            
            <button
              onClick={() => setReassignContact(null)}
              className="w-full px-4 py-2 text-gray-400 hover:text-white transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
