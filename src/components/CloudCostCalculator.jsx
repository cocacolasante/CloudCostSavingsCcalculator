import React, { useState, useEffect, useMemo } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer,
} from 'recharts';
import ionosLogo from '../ionoslogo.svg';

// ─── Global Constants ─────────────────────────────────────────────────────────
// EUR→USD — retained for any future EUR-denominated prices
const EUR_TO_USD = 1.08;
const HOURS_PER_MONTH = 730;

// ─── IONOS Pricing (USD, source: docs.ionos.com/cloud — IONOS Cloud Inc., Mar 2026) ──
const IONOS_VCPU_RATE        = 0.013;   // $/vCPU/hr
const IONOS_RAM_RATE         = 0.0022;  // $/GB RAM/hr
const IONOS_WIN_LICENSE_VCPU = 0.0175;  // $/vCPU/hr — Windows Server on vCPU servers
const IONOS_WIN_LICENSE_CUBE = 0.0079;  // $/vCPU/hr — Windows Server on Cloud Cubes
const IONOS_HDD_RATE         = 0.0533;  // $/GB/month
const IONOS_SSD_RATE         = 0.08;    // $/GB/month (SSD Standard)
// Egress: USD, source: docs.ionos.com/cloud — outgoing public traffic
// First 2 TB/month free; tiered beyond that
const IONOS_EGRESS_FREE_GB = 2048;        // 2 TB free
const IONOS_EGRESS_T1 = 0.036;           // $/GB — 2 TB to 10 TB
const IONOS_EGRESS_T2 = 0.030;           // $/GB — 10 TB to 50 TB
const IONOS_EGRESS_T3 = 0.024;           // $/GB — 50 TB to 150 TB
const IONOS_EGRESS_T4 = 0.018;           // $/GB — above 150 TB

// Cloud Cubes — flat hourly rates include built-in storage (source: docs.ionos.com/cloud)
const IONOS_CUBES = {
  basic: {
    small:  { vcpu: 2,  ramGB: 4,  storageGB: 120,  ratePerHr: 0.014 },
    medium: { vcpu: 4,  ramGB: 8,  storageGB: 240,  ratePerHr: 0.026 },
    large:  { vcpu: 8,  ramGB: 16, storageGB: 480,  ratePerHr: 0.048 },
    xlarge: { vcpu: 16, ramGB: 32, storageGB: 960,  ratePerHr: 0.091 },
  },
  memory: {
    small:  { vcpu: 2,  ramGB: 8,  storageGB: 120,  ratePerHr: 0.019 },
    medium: { vcpu: 4,  ramGB: 16, storageGB: 240,  ratePerHr: 0.035 },
    large:  { vcpu: 8,  ramGB: 32, storageGB: 480,  ratePerHr: 0.067 },
    xlarge: { vcpu: 16, ramGB: 64, storageGB: 960,  ratePerHr: 0.125 },
  },
};

// Azure pricing fetched through Vite proxy (/azure-pricing → https://prices.azure.com)
const AZURE_PROXY_BASE = '/azure-pricing/api/retail/prices';

// ─── IONOS Brand Colors ───────────────────────────────────────────────────────
const BRAND = {
  // Backgrounds
  bg:          '#02102b',   // Corporate stage dark
  bgPanel:     '#0b2a63',   // Blue 700
  bgCard:      '#071d45',   // Slightly lighter than bg
  bgFeatured:  '#0a2255',   // Featured card base
  border:      '#1a3a6b',   // Subtle border
  borderHover: '#1474c4',   // Blue 400

  // IONOS signature colors
  ionosCyan:   '#11c7e6',   // Sky 300 — primary IONOS accent
  ionosBlue:   '#1474c4',   // Blue 400 — primary interactive
  ionosDark:   '#001b41',   // Blue 800 — deepest navy
  ionosGold:   '#ffaa00',   // Gold — savings/promo

  // Competitor colors (kept distinct from IONOS blues)
  aws:   '#ff9900',
  gcp:   '#34a853',
  azure: '#50b3f5',         // Lighter blue — different from IONOS brand blues

  // Text
  textPrimary:   '#e8f1fb',
  textSecondary: '#7a99c0',
  textMuted:     '#465a75',

  // Gradient
  gradientStart: '#02102b',
  gradientEnd:   '#003d8f',
};

// ─── Instance Definitions ─────────────────────────────────────────────────────
const INSTANCE_TYPES = [
  { id: 'small',  label: 'Small',  vcpu: 2,  ramGB: 8,  awsSku: 'm6i.large',    gcpSku: 'n2-standard-2'  },
  { id: 'medium', label: 'Medium', vcpu: 4,  ramGB: 16, awsSku: 'm6i.xlarge',   gcpSku: 'n2-standard-4'  },
  { id: 'large',  label: 'Large',  vcpu: 8,  ramGB: 32, awsSku: 'm6i.2xlarge',  gcpSku: 'n2-standard-8'  },
  { id: 'xlarge', label: 'XLarge', vcpu: 16, ramGB: 64, awsSku: 'm6i.4xlarge',  gcpSku: 'n2-standard-16' },
];

// ─── Pricing Tables ───────────────────────────────────────────────────────────
const AWS_COMPUTE = {
  'm6i.large':   0.096,
  'm6i.xlarge':  0.192,
  'm6i.2xlarge': 0.384,
  'm6i.4xlarge': 0.768,
};

const GCP_COMPUTE = {
  'n2-standard-2':  0.0971,
  'n2-standard-4':  0.1942,
  'n2-standard-8':  0.3885,
  'n2-standard-16': 0.7769,
};

// Verified Mar 2026 — AWS RI No-Upfront rates from Vantage (m6i.large $0.064/1yr, $0.044/3yr vs $0.096 on-demand)
const AWS_RI_DISCOUNTS  = { ondemand: 0, '1year': 0.333, '3year': 0.542 };
// Verified Mar 2026 — GCP N2 resource-based committed use discounts (cloud.google.com/compute/docs)
const GCP_CUD_DISCOUNTS = { ondemand: 0, '1year': 0.37,  '3year': 0.55  };
// Azure reserved discounts (applied to live-fetched or fallback rates)
const AZURE_RI_DISCOUNTS = { ondemand: 0, '1year': 0.30, '3year': 0.50 };

const AZURE_FALLBACK = {
  compute:     { small: 0.096, medium: 0.192, large: 0.384, xlarge: 0.768 },
  storagePerGB: 0.115,
  egressPerGB:  0.087,
};

// ─── Cost Calculators ─────────────────────────────────────────────────────────
// serverType: 'vcpu' | 'basic-cube' | 'memory-cube'
// Cubes include storage in their flat rate — storageGB only applies to vCPU servers
function calcIonos(inst, qty, storageGB, storageType, egressGB, os, serverType) {
  let compute;
  if (serverType === 'vcpu') {
    const basePerHr = inst.vcpu * IONOS_VCPU_RATE + inst.ramGB * IONOS_RAM_RATE;
    const winPerHr  = os === 'windows' ? inst.vcpu * IONOS_WIN_LICENSE_VCPU : 0;
    compute = (basePerHr + winPerHr) * HOURS_PER_MONTH * qty;
  } else {
    const series   = serverType === 'basic-cube' ? 'basic' : 'memory';
    const cube     = IONOS_CUBES[series][inst.id];
    const winPerHr = os === 'windows' ? cube.vcpu * IONOS_WIN_LICENSE_CUBE : 0;
    compute = (cube.ratePerHr + winPerHr) * HOURS_PER_MONTH * qty;
  }
  // Cubes include built-in storage — only charge block storage for vCPU servers
  const storage = serverType === 'vcpu'
    ? (storageType === 'ssd' ? IONOS_SSD_RATE : IONOS_HDD_RATE) * storageGB * qty
    : 0;
  // Egress: 2 TB/month free, then USD tiered rates
  const billable = Math.max(egressGB - IONOS_EGRESS_FREE_GB, 0);
  const e1 = Math.min(billable, 8192);                               // 2–10 TB
  const e2 = Math.min(Math.max(billable - 8192, 0), 40960);         // 10–50 TB
  const e3 = Math.min(Math.max(billable - 49152, 0), 102400);       // 50–150 TB
  const e4 = Math.max(billable - 151552, 0);                        // 150 TB+
  const egress = e1 * IONOS_EGRESS_T1 + e2 * IONOS_EGRESS_T2 + e3 * IONOS_EGRESS_T3 + e4 * IONOS_EGRESS_T4;
  return { compute, storage, egress, total: compute + storage + egress };
}

function calcAws(inst, qty, storageGB, storageType, egressGB, os, commitment) {
  let rate = AWS_COMPUTE[inst.awsSku];
  if (os === 'windows') rate *= 1.32; // TODO: verify exact Windows multiplier via AWS Pricing Calculator
  rate *= (1 - (AWS_RI_DISCOUNTS[commitment] || 0));
  const compute = rate * HOURS_PER_MONTH * qty;
  const storage = 0.08 * storageGB * qty;  // EBS gp3 — verified $0.08/GB/mo
  // Egress tiers — verified Mar 2026: 100 GB free, then 4 tiers to internet
  const rem = Math.max(egressGB - 100, 0);
  const t1 = Math.min(rem, 10000);                               // 0–10 TB  $0.09/GB
  const t2 = Math.min(Math.max(rem - 10000, 0), 40000);         // 10–50 TB $0.085/GB
  const t3 = Math.min(Math.max(rem - 50000, 0), 102400);        // 50–150 TB $0.07/GB
  const t4 = Math.max(rem - 152400, 0);                         // 150 TB+   $0.05/GB
  const egress = t1 * 0.09 + t2 * 0.085 + t3 * 0.07 + t4 * 0.05;
  return { compute, storage, egress, total: compute + storage + egress };
}

function calcGcp(inst, qty, storageGB, storageType, egressGB, os, commitment, region) {
  let rate = GCP_COMPUTE[inst.gcpSku];
  if (os === 'windows') rate += 0.046 * inst.vcpu;  // Windows Server license — verified $0.046/vCPU/hr Mar 2026
  rate *= (1 - (GCP_CUD_DISCOUNTS[commitment] || 0));
  const compute = rate * HOURS_PER_MONTH * qty;
  const storage = 0.17 * storageGB * qty;  // pd-ssd $0.17/GB/mo both regions — verified Mar 2026
  // Egress Premium Tier to internet — verified Mar 2026 (cloud.google.com/network-tiers/pricing)
  const t1 = Math.min(egressGB, 1024);
  const t2 = Math.min(Math.max(egressGB - 1024, 0), 9 * 1024);
  const t3 = Math.max(egressGB - 10240, 0);
  const egress = t1 * 0.12 + t2 * 0.11 + t3 * 0.08;
  return { compute, storage, egress, total: compute + storage + egress };
}

function calcAzure(inst, qty, storageGB, storageType, egressGB, os, commitment, prices) {
  const p = prices || AZURE_FALLBACK;
  let rate = p.compute?.[inst.id] ?? AZURE_FALLBACK.compute[inst.id];
  if (os === 'windows') rate *= 1.25;
  rate *= (1 - (AZURE_RI_DISCOUNTS[commitment] || 0));
  const compute = rate * HOURS_PER_MONTH * qty;
  const storage = (p.storagePerGB ?? AZURE_FALLBACK.storagePerGB) * storageGB * qty;
  const eRate   = p.egressPerGB ?? AZURE_FALLBACK.egressPerGB;
  const egress  = egressGB <= 100 ? 0 : (egressGB - 100) * eRate;
  return { compute, storage, egress, total: compute + storage + egress };
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const fmt   = (n) => '$' + Math.max(0, Math.round(n)).toLocaleString();
const fmtGB = (n) => n >= 1000 ? `${(n / 1000).toFixed(1)} TB` : `${n} GB`;

// ─── Sub-components ───────────────────────────────────────────────────────────

function Spinner({ color = BRAND.azure }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14"
      style={{ animation: 'ionos-spin 0.8s linear infinite', display: 'block' }}>
      <circle cx="7" cy="7" r="5" fill="none" stroke={color}
        strokeWidth="2" strokeDasharray="20 12" strokeLinecap="round" />
    </svg>
  );
}

function LivePill({ loading, lastUpdated, error }) {
  if (loading) {
    return (
      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px',
        fontSize: '10px', color: BRAND.textSecondary, fontWeight: 600 }}>
        <Spinner color={BRAND.azure} />
        Fetching live…
      </span>
    );
  }
  if (error) {
    return (
      <span style={{ fontSize: '10px', color: '#f85149', fontWeight: 600 }}>
        ⚠ Estimated
      </span>
    );
  }
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '5px',
      fontSize: '10px', color: '#3fb950', fontWeight: 700, letterSpacing: '0.3px' }}>
      <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#3fb950',
        animation: 'ionos-pulse 2s ease-in-out infinite', display: 'inline-block' }} />
      LIVE{lastUpdated ? ` · ${lastUpdated}` : ''}
    </span>
  );
}

function StaticPill({ color, children }) {
  return (
    <span style={{
      fontSize: '10px', padding: '3px 8px', borderRadius: '20px',
      background: color + '1a', color, fontWeight: 700,
      border: `1px solid ${color}40`, whiteSpace: 'nowrap', letterSpacing: '0.2px',
    }}>
      {children}
    </span>
  );
}

function SegmentedControl({ options, value, onChange, accentColor }) {
  return (
    <div style={{ display: 'flex', gap: '3px', background: BRAND.bg,
      borderRadius: '8px', padding: '3px', border: `1px solid ${BRAND.border}` }}>
      {options.map(([v, label]) => {
        const active = v === value;
        return (
          <button key={v} onClick={() => onChange(v)} style={{
            flex: 1, padding: '7px 4px', border: 'none', borderRadius: '6px',
            cursor: 'pointer', fontSize: '12px', fontWeight: 600, transition: 'all 0.15s',
            background: active ? (accentColor || BRAND.ionosBlue) : 'transparent',
            color: active ? '#fff' : BRAND.textSecondary,
            boxShadow: active ? `0 0 10px ${(accentColor || BRAND.ionosBlue)}44` : 'none',
          }}>
            {label}
          </button>
        );
      })}
    </div>
  );
}

function CostRow({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between',
      alignItems: 'center', padding: '6px 0', borderBottom: `1px solid ${BRAND.border}` }}>
      <span style={{ fontSize: '12px', color: BRAND.textSecondary }}>{label}</span>
      <span style={{ fontFamily: "'Overpass Mono', 'IBM Plex Mono', monospace",
        fontSize: '13px', fontWeight: 600, color: BRAND.textPrimary }}>{value}</span>
    </div>
  );
}

function ProviderCard({ name, color, costs, featured, pill, saving, savingLabel, serverTypeBadge }) {
  return (
    <div style={{
      background: featured
        ? `linear-gradient(145deg, ${BRAND.bgFeatured} 0%, ${BRAND.ionosDark} 100%)`
        : BRAND.bgCard,
      borderRadius: '12px',
      padding: featured ? '24px' : '18px',
      border: featured ? `1px solid ${BRAND.ionosCyan}55` : `1px solid ${BRAND.border}`,
      boxShadow: featured
        ? `0 0 32px ${BRAND.ionosCyan}22, 0 0 64px ${BRAND.ionosCyan}0d, inset 0 1px 0 ${BRAND.ionosCyan}33`
        : 'none',
      position: 'relative',
      transition: 'box-shadow 0.3s',
    }}>
      {featured && (
        <div style={{
          position: 'absolute', top: 0, left: '50%', transform: 'translateX(-50%)',
          background: `linear-gradient(90deg, ${BRAND.ionosCyan}, ${BRAND.ionosBlue})`,
          color: '#fff', fontSize: '10px', fontWeight: 800,
          padding: '4px 16px', borderRadius: '0 0 8px 8px', letterSpacing: '1px',
        }}>
          FEATURED PROVIDER
        </div>
      )}

      <div style={{ display: 'flex', justifyContent: 'space-between',
        alignItems: 'flex-start', marginBottom: '14px', marginTop: featured ? '10px' : 0 }}>
        <div>
          <div style={{ fontSize: featured ? '18px' : '15px', fontWeight: 700, color, lineHeight: 1.2 }}>
            {name}
          </div>
          {featured && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginTop: '4px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '11px', color: BRAND.ionosCyan + 'bb', fontWeight: 500 }}>
                No commitment · Flat-rate egress · Hourly billing
              </span>
              {serverTypeBadge && (
                <span style={{
                  fontSize: '10px', fontWeight: 800, padding: '2px 8px', borderRadius: '20px',
                  background: BRAND.ionosCyan, color: BRAND.ionosDark, letterSpacing: '0.3px',
                }}>
                  {serverTypeBadge}
                </span>
              )}
            </div>
          )}
        </div>
        <div>{pill}</div>
      </div>

      <CostRow label="Compute / mo" value={fmt(costs.compute)} />
      <CostRow label="Storage / mo"  value={fmt(costs.storage)} />
      <CostRow label="Egress / mo"   value={fmt(costs.egress)} />

      <div style={{ marginTop: '14px' }}>
        <span style={{
          fontFamily: "'Overpass Mono', 'IBM Plex Mono', monospace",
          fontSize: '30px', fontWeight: 800, color, lineHeight: 1,
        }}>
          {fmt(costs.total)}
        </span>
        <span style={{ fontSize: '13px', color: BRAND.textSecondary, marginLeft: '4px' }}>/mo</span>
        <div style={{ fontFamily: "'Overpass Mono', 'IBM Plex Mono', monospace",
          fontSize: '12px', color: BRAND.textMuted, marginTop: '4px' }}>
          {fmt(costs.total * 12)} / year
        </div>
      </div>

      {saving > 0 && (
        <div style={{
          marginTop: '12px', padding: '8px 12px', borderRadius: '8px',
          background: BRAND.ionosGold + '1a', border: `1px solid ${BRAND.ionosGold}44`,
          fontFamily: "'Overpass Mono', 'IBM Plex Mono', monospace",
          fontSize: '12px', fontWeight: 700, color: BRAND.ionosGold,
          display: 'flex', alignItems: 'center', gap: '6px',
        }}>
          <span style={{ fontSize: '14px' }}>▼</span>
          Save {fmt(saving)}/mo vs {savingLabel}
        </div>
      )}
    </div>
  );
}

function CustomTooltip({ active, payload, label }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{
      background: BRAND.bgPanel, border: `1px solid ${BRAND.border}`, borderRadius: '10px',
      padding: '12px 16px', boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
    }}>
      <p style={{ margin: '0 0 10px', color: BRAND.textPrimary, fontWeight: 700, fontSize: '13px' }}>{label}</p>
      {payload.map((p) => (
        <div key={p.name} style={{
          display: 'flex', justifyContent: 'space-between', gap: '24px',
          fontFamily: "'Overpass Mono', 'IBM Plex Mono', monospace",
          fontSize: '12px', color: p.color, marginBottom: '4px',
        }}>
          <span style={{ color: BRAND.textSecondary }}>{p.name}</span>
          <span style={{ fontWeight: 700 }}>${p.value.toLocaleString()}</span>
        </div>
      ))}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
export default function CloudCostCalculator() {
  const [instanceType,     setInstanceType]     = useState('small');
  const [ionosServerType,  setIonosServerType]  = useState('vcpu');  // 'vcpu' | 'basic-cube' | 'memory-cube'
  const [quantity,         setQuantity]         = useState(1);
  const [storageType,      setStorageType]      = useState('ssd');
  const [storageGB,        setStorageGB]        = useState(500);
  const [os,               setOs]               = useState('linux');
  const [commitment,       setCommitment]       = useState('ondemand');
  const [region,           setRegion]           = useState('northamerica');
  const [egressGB,         setEgressGB]         = useState(1000);

  const [azurePrices,      setAzurePrices]      = useState(null);
  const [azureLoading,     setAzureLoading]     = useState(true);
  const [azureError,       setAzureError]       = useState(null);
  const [azureLastUpdated, setAzureLastUpdated] = useState(null);

  // Inject IONOS fonts + global keyframes
  useEffect(() => {
    const link = document.createElement('link');
    link.rel  = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Overpass:wght@400;600;700;800&family=Open+Sans:wght@400;500;600;700&family=Overpass+Mono:wght@400;600;700&display=swap';
    document.head.appendChild(link);

    const style = document.createElement('style');
    style.textContent = `
      *, *::before, *::after { box-sizing: border-box; }
      @keyframes ionos-pulse { 0%,100%{opacity:1;transform:scale(1)} 50%{opacity:0.5;transform:scale(0.85)} }
      @keyframes ionos-spin  { to { transform: rotate(360deg); } }
      @keyframes ionos-glow  { 0%,100%{box-shadow:0 0 32px #11c7e622} 50%{box-shadow:0 0 48px #11c7e644} }
      input[type=range] {
        -webkit-appearance: none; height: 4px; border-radius: 4px; outline: none;
        background: #1a3a6b;
      }
      input[type=range]::-webkit-slider-thumb {
        -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%;
        background: linear-gradient(135deg, #11c7e6, #1474c4);
        cursor: pointer; border: 2px solid #02102b;
        box-shadow: 0 0 10px #11c7e666;
      }
      input[type=range]::-moz-range-thumb {
        width: 18px; height: 18px; border-radius: 50%;
        background: linear-gradient(135deg, #11c7e6, #1474c4);
        cursor: pointer; border: 2px solid #02102b;
      }
    `;
    document.head.appendChild(style);
    return () => {
      document.head.removeChild(link);
      document.head.removeChild(style);
    };
  }, []);

  // Fetch Azure pricing via Vite proxy (avoids CORS)
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      setAzureLoading(true);
      setAzureError(null);
      try {
        const armRegion = region === 'europe' ? 'westeurope' : 'eastus';
        const skuNames  = { small: 'D2s v5', medium: 'D4s v5', large: 'D8s v5', xlarge: 'D16s v5' };

        // ── Compute (Dsv5 Linux on-demand) ────────────────────────────────
        const computeFilter =
          `serviceName eq 'Virtual Machines'` +
          ` and armRegionName eq '${armRegion}'` +
          ` and priceType eq 'Consumption'` +
          ` and contains(skuName, 'v5')`;
        const computeRes  = await fetch(`${AZURE_PROXY_BASE}?$filter=${encodeURIComponent(computeFilter)}&$top=200`);
        if (!computeRes.ok) throw new Error(`HTTP ${computeRes.status}`);
        const computeData = await computeRes.json();
        const items       = computeData.Items || [];

        const compute = {};
        for (const [key, sku] of Object.entries(skuNames)) {
          const match = items.find(i =>
            i.skuName === sku &&
            !i.productName?.toLowerCase().includes('windows') &&
            !i.skuName?.includes('Spot') &&
            !i.skuName?.includes('Low Priority') &&
            i.retailPrice > 0
          );
          compute[key] = match ? match.retailPrice : AZURE_FALLBACK.compute[key];
        }

        // ── Storage (Premium SSD P10, normalized to per-GB) ───────────────
        let storagePerGB = AZURE_FALLBACK.storagePerGB;
        try {
          const storFilter =
            `serviceName eq 'Storage'` +
            ` and armRegionName eq '${armRegion}'` +
            ` and contains(productName, 'Premium SSD')` +
            ` and priceType eq 'Consumption'`;
          const storRes  = await fetch(`${AZURE_PROXY_BASE}?$filter=${encodeURIComponent(storFilter)}`);
          if (storRes.ok) {
            const storData = await storRes.json();
            const p10 = (storData.Items || []).find(i => i.skuName?.includes('P10') && i.retailPrice > 0);
            if (p10) storagePerGB = p10.retailPrice / 128;
          }
        } catch (_) { /* keep fallback */ }

        // ── Egress (Bandwidth) ─────────────────────────────────────────────
        let egressPerGB = AZURE_FALLBACK.egressPerGB;
        try {
          const bwFilter = `serviceName eq 'Bandwidth' and armRegionName eq '${armRegion}'`;
          const bwRes    = await fetch(`${AZURE_PROXY_BASE}?$filter=${encodeURIComponent(bwFilter)}`);
          if (bwRes.ok) {
            const bwData = await bwRes.json();
            const match  = (bwData.Items || []).find(i =>
              i.unitOfMeasure === '1 GB' &&
              i.retailPrice > 0 &&
              (i.meterName?.toLowerCase().includes('egress') ||
               i.meterName?.toLowerCase().includes('out'))
            );
            if (match) egressPerGB = match.retailPrice;
          }
        } catch (_) { /* keep fallback */ }

        if (!cancelled) {
          setAzurePrices({ compute, storagePerGB, egressPerGB });
          setAzureLastUpdated(new Date().toLocaleTimeString());
        }
      } catch (err) {
        if (!cancelled) { setAzureError(err.message); setAzurePrices(null); }
      } finally {
        if (!cancelled) setAzureLoading(false);
      }
    };
    run();
    return () => { cancelled = true; };
  }, [region]);

  const instance = INSTANCE_TYPES.find(i => i.id === instanceType);

  // Resolved cube spec for the current selection (null when serverType is 'vcpu')
  const ionosCubeSpec = ionosServerType !== 'vcpu'
    ? IONOS_CUBES[ionosServerType === 'basic-cube' ? 'basic' : 'memory'][instanceType]
    : null;

  const costs = useMemo(() => ({
    ionos: calcIonos(instance, quantity, storageGB, storageType, egressGB, os, ionosServerType),
    aws:   calcAws(instance, quantity, storageGB, storageType, egressGB, os, commitment),
    gcp:   calcGcp(instance, quantity, storageGB, storageType, egressGB, os, commitment, region),
    azure: calcAzure(instance, quantity, storageGB, storageType, egressGB, os, commitment, azurePrices),
  }), [instance, quantity, storageGB, storageType, egressGB, os, commitment, region, azurePrices, ionosServerType]);

  const chartData = useMemo(() => [
    { name: 'Compute', IONOS: Math.round(costs.ionos.compute), AWS: Math.round(costs.aws.compute), GCP: Math.round(costs.gcp.compute), Azure: Math.round(costs.azure.compute) },
    { name: 'Storage', IONOS: Math.round(costs.ionos.storage), AWS: Math.round(costs.aws.storage), GCP: Math.round(costs.gcp.storage), Azure: Math.round(costs.azure.storage) },
    { name: 'Egress',  IONOS: Math.round(costs.ionos.egress),  AWS: Math.round(costs.aws.egress),  GCP: Math.round(costs.gcp.egress),  Azure: Math.round(costs.azure.egress) },
    { name: 'Total',   IONOS: Math.round(costs.ionos.total),   AWS: Math.round(costs.aws.total),   GCP: Math.round(costs.gcp.total),   Azure: Math.round(costs.azure.total) },
  ], [costs]);

  const maxSavings    = Math.max(0, Math.max(costs.aws.total, costs.gcp.total, costs.azure.total) - costs.ionos.total);
  const annualSavings = maxSavings * 12;

  // Egress slider fill %
  const egressPct = (egressGB / 50000) * 100;
  // IONOS free tier ends at 2 TB (2048 GB); advantage zone starts there
  const advantagePct = (IONOS_EGRESS_FREE_GB / 50000) * 100;

  // ─── Panel section label ──────────────────────────────────────────────────
  const SectionLabel = ({ children }) => (
    <div style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '1.2px',
      textTransform: 'uppercase', color: BRAND.textMuted, marginBottom: '10px',
      paddingBottom: '6px', borderBottom: `1px solid ${BRAND.border}` }}>
      {children}
    </div>
  );

  return (
    <div style={{
      fontFamily: "'Open Sans', Arial, sans-serif",
      background: `linear-gradient(160deg, ${BRAND.gradientStart} 0%, ${BRAND.bg} 60%)`,
      minHeight: '100vh', color: BRAND.textPrimary, padding: '28px',
    }}>

      {/* ── Header ──────────────────────────────────────────────────────── */}
      <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '32px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          {/* IONOS logo */}
          <img
            src={ionosLogo}
            alt="IONOS"
            style={{ height: '30px', width: 'auto', display: 'block' }}
          />
          <div style={{ width: '1px', height: '28px', background: BRAND.border }} />
          <div>
            <div style={{ fontSize: '18px', fontWeight: 700, fontFamily: "'Overpass', sans-serif", letterSpacing: '-0.3px' }}>
              Cloud Cost Calculator
            </div>
            <div style={{ fontSize: '12px', color: BRAND.textSecondary, marginTop: '1px' }}>
              Compare cloud infrastructure pricing in real time
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
          <StaticPill color={BRAND.aws}>AWS Mar 2026</StaticPill>
          <StaticPill color={BRAND.gcp}>GCP Mar 2026</StaticPill>
          <StaticPill color={BRAND.ionosCyan}>IONOS Mar 2026</StaticPill>
          <LivePill loading={azureLoading} lastUpdated={azureLastUpdated} error={azureError} />
        </div>
      </header>

      {/* ── Main layout: sidebar + content ──────────────────────────────── */}
      <div style={{ display: 'grid', gridTemplateColumns: '300px 1fr', gap: '24px', alignItems: 'start' }}>

        {/* ── Left: Config Panel ─────────────────────────────────────────── */}
        <div style={{
          background: BRAND.bgPanel, borderRadius: '14px', padding: '20px',
          border: `1px solid ${BRAND.border}`, position: 'sticky', top: '24px',
        }}>
          <div style={{ fontSize: '13px', fontWeight: 700, marginBottom: '20px',
            fontFamily: "'Overpass', sans-serif", color: BRAND.textPrimary }}>
            Configuration
          </div>

          {/* IONOS Server Type */}
          <div style={{
            marginBottom: '20px', background: `${BRAND.ionosCyan}0d`, borderRadius: '10px',
            padding: '12px', border: `1px solid ${BRAND.ionosCyan}33`,
          }}>
            <SectionLabel>IONOS Server Type</SectionLabel>
            <SegmentedControl
              options={[['vcpu','vCPU'],['basic-cube','Basic Cube'],['memory-cube','Memory Cube']]}
              value={ionosServerType} onChange={setIonosServerType}
              accentColor={BRAND.ionosCyan}
            />
            <div style={{ marginTop: '8px', fontSize: '11px', color: BRAND.textSecondary, lineHeight: 1.5 }}>
              {ionosServerType === 'vcpu' && (
                <span>Flexible per-core pricing · $0.013/vCPU/hr + $0.0022/GB/hr</span>
              )}
              {ionosServerType === 'basic-cube' && (
                <span style={{ color: BRAND.ionosCyan }}>
                  Fixed hourly bundle · Includes built-in SSD storage
                </span>
              )}
              {ionosServerType === 'memory-cube' && (
                <span style={{ color: BRAND.ionosCyan }}>
                  High-RAM bundle · 2× RAM vs Basic · Includes built-in SSD storage
                </span>
              )}
            </div>
          </div>

          {/* Instance Size */}
          <div style={{ marginBottom: '20px' }}>
            <SectionLabel>Instance Size</SectionLabel>
            <SegmentedControl
              options={INSTANCE_TYPES.map(t => [t.id, t.label])}
              value={instanceType} onChange={setInstanceType}
              accentColor={BRAND.ionosBlue}
            />
            {/* Show cube specs when a cube type is selected, otherwise vCPU server specs */}
            {ionosCubeSpec ? (
              <div style={{ marginTop: '6px', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                <div style={{ fontSize: '11px', color: BRAND.ionosCyan,
                  fontFamily: "'Overpass Mono', monospace", fontWeight: 600 }}>
                  {ionosCubeSpec.vcpu} vCPU · {ionosCubeSpec.ramGB} GB RAM · {ionosCubeSpec.storageGB} GB storage
                </div>
                <div style={{ fontSize: '11px', color: BRAND.ionosGold,
                  fontFamily: "'Overpass Mono', monospace", fontWeight: 700 }}>
                  ${ionosCubeSpec.ratePerHr}/hr flat
                  {os === 'windows' && ` + $${(ionosCubeSpec.vcpu * IONOS_WIN_LICENSE_CUBE).toFixed(4)}/hr Win`}
                </div>
              </div>
            ) : (
              <div style={{ marginTop: '6px', fontSize: '11px',
                color: BRAND.ionosCyan, fontFamily: "'Overpass Mono', monospace", fontWeight: 600 }}>
                {instance.vcpu} vCPU · {instance.ramGB} GB RAM
                {os === 'windows' && ` · +$${(instance.vcpu * IONOS_WIN_LICENSE_VCPU).toFixed(4)}/hr Win`}
              </div>
            )}
          </div>

          {/* Quantity */}
          <div style={{ marginBottom: '20px' }}>
            <SectionLabel>Servers</SectionLabel>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', color: BRAND.textSecondary }}>Quantity</span>
              <span style={{ fontFamily: "'Overpass Mono', monospace",
                color: BRAND.ionosCyan, fontSize: '13px', fontWeight: 700 }}>
                {quantity}
              </span>
            </div>
            <input type="range" min="1" max="100" value={quantity}
              onChange={e => setQuantity(+e.target.value)}
              style={{ width: '100%', cursor: 'pointer',
                background: `linear-gradient(to right, ${BRAND.ionosCyan} ${quantity}%, ${BRAND.border} ${quantity}%)` }} />
            <div style={{ display: 'flex', justifyContent: 'space-between',
              fontSize: '10px', color: BRAND.textMuted, marginTop: '4px' }}>
              <span>1</span><span>50</span><span>100</span>
            </div>
          </div>

          {/* OS */}
          <div style={{ marginBottom: '20px' }}>
            <SectionLabel>Operating System</SectionLabel>
            <SegmentedControl
              options={[['linux','Linux'],['windows','Windows']]}
              value={os} onChange={setOs}
              accentColor={BRAND.ionosBlue}
            />
            {os === 'windows' && (
              <div style={{ marginTop: '5px', fontSize: '11px', color: BRAND.ionosGold, lineHeight: 1.5 }}>
                IONOS: ${ionosServerType === 'vcpu' ? '0.0175' : '0.0079'}/vCPU/hr
                {' '}({ionosServerType === 'vcpu' ? 'vCPU server' : 'cube'} rate)
                <br />AWS, GCP & Azure: surcharges applied
              </div>
            )}
          </div>

          {/* Commitment */}
          <div style={{ marginBottom: '20px' }}>
            <SectionLabel>Commitment</SectionLabel>
            <SegmentedControl
              options={[['ondemand','On-Demand'],['1year','1-Year'],['3year','3-Year']]}
              value={commitment} onChange={setCommitment}
              accentColor={BRAND.ionosBlue}
            />
            {commitment !== 'ondemand' && (
              <div style={{ marginTop: '5px', fontSize: '11px', color: BRAND.ionosCyan, fontWeight: 600 }}>
                IONOS: same price — no commitment needed
              </div>
            )}
          </div>

          {/* Region */}
          <div style={{ marginBottom: '20px' }}>
            <SectionLabel>Region</SectionLabel>
            <SegmentedControl
              options={[['northamerica','N. America'],['europe','Europe']]}
              value={region} onChange={setRegion}
              accentColor={BRAND.ionosBlue}
            />
          </div>

          {/* Storage — hidden for cubes (storage is included in their flat rate) */}
          {ionosServerType === 'vcpu' ? (
            <div style={{ marginBottom: '20px' }}>
              <SectionLabel>Storage</SectionLabel>
              <SegmentedControl
                options={[['ssd','SSD'],['hdd','HDD']]}
                value={storageType} onChange={setStorageType}
                accentColor={BRAND.ionosBlue}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between',
                margin: '10px 0 8px', alignItems: 'center' }}>
                <span style={{ fontSize: '12px', color: BRAND.textSecondary }}>Size per server</span>
                <span style={{ fontFamily: "'Overpass Mono', monospace",
                  color: BRAND.ionosCyan, fontSize: '13px', fontWeight: 700 }}>
                  {fmtGB(storageGB)}
                </span>
              </div>
              <input type="range" min="50" max="20000" step="50" value={storageGB}
                onChange={e => setStorageGB(+e.target.value)}
                style={{ width: '100%', cursor: 'pointer',
                  background: `linear-gradient(to right, ${BRAND.ionosCyan} ${storageGB / 200}%, ${BRAND.border} ${storageGB / 200}%)` }} />
              <div style={{ display: 'flex', justifyContent: 'space-between',
                fontSize: '10px', color: BRAND.textMuted, marginTop: '4px' }}>
                <span>50 GB</span><span>10 TB</span><span>20 TB</span>
              </div>
            </div>
          ) : (
            <div style={{ marginBottom: '20px', padding: '10px 12px', borderRadius: '8px',
              background: `${BRAND.ionosCyan}0d`, border: `1px solid ${BRAND.ionosCyan}22` }}>
              <div style={{ fontSize: '11px', color: BRAND.ionosCyan, fontWeight: 600, marginBottom: '2px' }}>
                Storage included in cube
              </div>
              <div style={{ fontSize: '11px', color: BRAND.textSecondary }}>
                {ionosCubeSpec?.storageGB} GB SSD built into the {ionosServerType === 'basic-cube' ? 'Basic' : 'Memory'} Cube flat rate
              </div>
            </div>
          )}

          {/* Egress — full width, prominent */}
          <div style={{
            background: BRAND.bg, borderRadius: '10px', padding: '14px',
            border: `1px solid ${BRAND.border}`, marginTop: '4px',
          }}>
            <div style={{ fontSize: '10px', fontWeight: 700, letterSpacing: '1.2px',
              textTransform: 'uppercase', color: BRAND.textMuted, marginBottom: '10px' }}>
              Monthly Outbound Transfer
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px' }}>
              <span style={{ fontSize: '12px', color: BRAND.textSecondary }}>Total egress</span>
              <span style={{ fontFamily: "'Overpass Mono', monospace",
                color: BRAND.ionosCyan, fontSize: '14px', fontWeight: 700 }}>
                {fmtGB(egressGB)}
              </span>
            </div>

            {/* Slider with advantage zone */}
            <div style={{ position: 'relative', paddingTop: '18px' }}>
              {egressGB > IONOS_EGRESS_FREE_GB ? (
                <div style={{
                  position: 'absolute', top: 0, right: 0,
                  fontSize: '9px', color: BRAND.ionosCyan, fontWeight: 700,
                  letterSpacing: '0.3px', background: `${BRAND.ionosCyan}1a`,
                  padding: '2px 7px', borderRadius: '4px', border: `1px solid ${BRAND.ionosCyan}33`,
                }}>
                  IONOS PAID ZONE
                </div>
              ) : (
                <div style={{
                  position: 'absolute', top: 0, right: 0,
                  fontSize: '9px', color: '#3fb950', fontWeight: 700,
                  letterSpacing: '0.3px', background: '#3fb95018',
                  padding: '2px 7px', borderRadius: '4px', border: '1px solid #3fb95033',
                }}>
                  IONOS FREE ZONE
                </div>
              )}
              <input type="range" min="0" max="50000" step="100" value={egressGB}
                onChange={e => setEgressGB(+e.target.value)}
                style={{ width: '100%', cursor: 'pointer',
                  background: `linear-gradient(to right, ${BRAND.ionosCyan} ${egressPct}%, ${BRAND.border} ${egressPct}%)` }} />
              {/* Advantage zone indicator on track */}
              <div style={{
                position: 'absolute', bottom: '10px',
                left: `${advantagePct}%`, width: `${100 - advantagePct}%`,
                height: '4px', borderRadius: '0 4px 4px 0',
                background: `${BRAND.ionosCyan}25`, pointerEvents: 'none',
                borderTop: `1px solid ${BRAND.ionosCyan}55`,
              }} />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between',
              fontSize: '10px', color: BRAND.textMuted, marginTop: '4px' }}>
              <span>0</span><span>25 TB</span><span>50 TB</span>
            </div>

            {/* Live egress breakdown */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px', marginTop: '12px' }}>
              {[
                ['IONOS', BRAND.ionosCyan, costs.ionos.egress],
                ['AWS',   BRAND.aws,       costs.aws.egress],
                ['GCP',   BRAND.gcp,       costs.gcp.egress],
                ['Azure', BRAND.azure,     costs.azure.egress],
              ].map(([name, color, val]) => (
                <div key={name} style={{ background: BRAND.bgPanel, borderRadius: '7px',
                  padding: '7px 10px', borderLeft: `3px solid ${color}` }}>
                  <div style={{ fontSize: '10px', color: BRAND.textMuted, marginBottom: '2px' }}>{name}</div>
                  <div style={{ fontFamily: "'Overpass Mono', monospace",
                    fontSize: '12px', fontWeight: 700, color }}>{fmt(val)}</div>
                </div>
              ))}
            </div>
            <div style={{ marginTop: '8px', fontSize: '10px', color: BRAND.ionosCyan + '99', textAlign: 'center' }}>
              IONOS: free up to 2 TB · competitors meter from first GB
            </div>
          </div>
        </div>

        {/* ── Right: Output ─────────────────────────────────────────────── */}
        <div>

          {/* Savings banner (shows when IONOS wins) */}
          {maxSavings > 0 && (
            <div style={{
              background: `linear-gradient(135deg, #051a10 0%, ${BRAND.ionosDark} 100%)`,
              border: `1px solid #238636`, borderRadius: '12px', padding: '20px 28px',
              marginBottom: '20px', display: 'flex', justifyContent: 'space-between', alignItems: 'center',
            }}>
              <div>
                <div style={{
                  fontFamily: "'Overpass', sans-serif", fontSize: '20px', fontWeight: 800,
                  color: '#3fb950', marginBottom: '4px',
                }}>
                  Save up to {fmt(maxSavings)}/month — {fmt(annualSavings)}/year
                </div>
                <div style={{ fontSize: '13px', color: BRAND.textSecondary }}>
                  No commitment required · No egress surprise bills
                </div>
              </div>
              <div style={{
                fontFamily: "'Overpass Mono', monospace", fontSize: '36px', fontWeight: 800,
                color: '#3fb950', opacity: 0.3,
              }}>↓</div>
            </div>
          )}

          {/* Cards grid */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '24px' }}>

            {/* IONOS — spans full width */}
            <div style={{ gridColumn: '1 / -1' }}>
              <ProviderCard
                name="IONOS Cloud"
                color={BRAND.ionosCyan}
                costs={costs.ionos}
                featured
                pill={<StaticPill color={BRAND.ionosCyan}>Mar 2026</StaticPill>}
                saving={Math.max(0, costs.aws.total - costs.ionos.total)}
                savingLabel="AWS"
                serverTypeBadge={
                  ionosServerType === 'vcpu'         ? 'vCPU Server'  :
                  ionosServerType === 'basic-cube'   ? 'Basic Cube'   : 'Memory Cube'
                }
              />
            </div>

            {/* AWS */}
            <ProviderCard
              name="Amazon AWS"
              color={BRAND.aws}
              costs={costs.aws}
              pill={<StaticPill color={BRAND.aws}>Mar 2026</StaticPill>}
            />

            {/* GCP */}
            <ProviderCard
              name="Google Cloud"
              color={BRAND.gcp}
              costs={costs.gcp}
              pill={<StaticPill color={BRAND.gcp}>Mar 2026</StaticPill>}
            />

            {/* Azure — full width, live */}
            <div style={{ gridColumn: '1 / -1' }}>
              <ProviderCard
                name="Microsoft Azure"
                color={BRAND.azure}
                costs={costs.azure}
                pill={<LivePill loading={azureLoading} lastUpdated={azureLastUpdated} error={azureError} />}
              />
              {azureError && (
                <div style={{ fontSize: '11px', color: '#f85149', marginTop: '6px', paddingLeft: '4px' }}>
                  ⚠ Live fetch failed ({azureError}) — displaying estimated values
                </div>
              )}
            </div>
          </div>

          {/* Bar Chart */}
          <div style={{
            background: BRAND.bgCard, borderRadius: '14px', padding: '24px',
            border: `1px solid ${BRAND.border}`, marginBottom: '20px',
          }}>
            <div style={{ fontFamily: "'Overpass', sans-serif", fontSize: '14px',
              fontWeight: 700, marginBottom: '20px', color: BRAND.textPrimary }}>
              Cost Breakdown (USD / month)
            </div>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={chartData} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}
                barGap={3} barCategoryGap="28%">
                <CartesianGrid strokeDasharray="3 3" stroke={BRAND.border} vertical={false} />
                <XAxis dataKey="name"
                  tick={{ fill: BRAND.textSecondary, fontSize: 12, fontFamily: "'Open Sans', sans-serif" }}
                  axisLine={false} tickLine={false} />
                <YAxis
                  tickFormatter={v => '$' + (v >= 1000 ? (v / 1000).toFixed(0) + 'k' : v)}
                  tick={{ fill: BRAND.textSecondary, fontSize: 11, fontFamily: "'Overpass Mono', monospace" }}
                  axisLine={false} tickLine={false} />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: '#ffffff06' }} />
                <Legend wrapperStyle={{ fontSize: '12px', fontFamily: "'Open Sans', sans-serif",
                  color: BRAND.textSecondary, paddingTop: '12px' }} />
                <Bar dataKey="IONOS" fill={BRAND.ionosCyan} radius={[4,4,0,0]} isAnimationActive animationDuration={500} />
                <Bar dataKey="AWS"   fill={BRAND.aws}       radius={[4,4,0,0]} isAnimationActive animationDuration={600} />
                <Bar dataKey="GCP"   fill={BRAND.gcp}       radius={[4,4,0,0]} isAnimationActive animationDuration={700} />
                <Bar dataKey="Azure" fill={BRAND.azure}     radius={[4,4,0,0]} isAnimationActive animationDuration={800} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* Footer */}
          <div style={{ fontSize: '11px', color: BRAND.textMuted, lineHeight: '1.9',
            borderTop: `1px solid ${BRAND.border}`, paddingTop: '16px' }}>
            <strong style={{ color: BRAND.textSecondary }}>Data sources:</strong>
            {' '}Azure pricing: live from prices.azure.com via proxy
            {' · '}AWS: hardcoded March 2026 — aws.amazon.com/ec2/pricing (refresh monthly)
            {' · '}GCP: hardcoded March 2026 — cloud.google.com/compute/all-pricing (refresh monthly)
            {' · '}IONOS: hardcoded March 2026 — docs.ionos.com/cloud (IONOS Cloud Inc. price list, refresh monthly)
            <br />
            EUR→USD conversion rate: {EUR_TO_USD}. All prices are estimated on-demand rates; actual billing may vary.
          </div>
        </div>
      </div>
    </div>
  );
}
