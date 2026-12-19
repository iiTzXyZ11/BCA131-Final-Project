export type FaultMode =
  | 'none'
  | 'fuse_open'
  | 'short_load'
  | 'reg_short'
  | 'cap_reversed'
  | 'diode_open'
  | 'transformer_short';

export type CameraPreset =
  | 'overview'
  | 'schematic'
  | 'primary'
  | 'regulator'
  | 'bulb';

export interface CircuitParams {
  acVoltageRms: number;       // Default 230 V
  acFrequency: 50 | 60;       // Default 50 Hz
  fuseRatingA: number;        // Default 1.0 A
  transformerSecVrms: number; // Secondary RMS at 230 V primary (Default 15 V)
  diodeDropV: number;         // Single 1N4007 forward drop (Default 0.7 V)
  filterCapUf: number;        // C1 electrolytic (Default 2200 uF)
  regulatorVout: number;      // LM78xx regulated voltage (Default 12 V)
  outputCapUf: number;        // C2 electrolytic (Default 10 uF)
  decouplingCapUf: number;    // C3 ceramic disc (Default 0.1 uF)
  bulbRatedV: number;         // Rated bulb voltage (Default 12 V)
  bulbRatedW: number;         // Rated bulb power (Default 6 W)
  powerOn: boolean;           // Mains switch
  fault: FaultMode;
}

export const DEFAULT_PARAMS: CircuitParams = {
  acVoltageRms: 230,
  acFrequency: 50,
  fuseRatingA: 1.0,
  transformerSecVrms: 15,
  diodeDropV: 0.7,
  filterCapUf: 2200,
  regulatorVout: 12,
  outputCapUf: 10,
  decouplingCapUf: 0.1,
  bulbRatedV: 12,
  bulbRatedW: 6,
  powerOn: true,
  fault: 'none',
};

export interface DamageState {
  bulbBurned: boolean;
  fuseBlown: boolean;
  capBurst: boolean;
  regulatorDamaged: boolean;
  transformerDamaged: boolean;
}

export const INITIAL_DAMAGE: DamageState = {
  bulbBurned: false,
  fuseBlown: false,
  capBurst: false,
  regulatorDamaged: false,
  transformerDamaged: false,
};

export interface CalculationStep {
  id: string;
  label: string;
  formula: string;
  substitution: string;
  result: string;
  status?: 'normal' | 'warn' | 'danger';
  note?: string;
}

export interface CircuitReadings {
  // Primary & Transformer
  turnsRatio: number;
  secondaryRmsV: number;
  secondaryPeakV: number;
  primaryCurrentA: number;
  primaryPowerW: number;

  // Bridge & Filter C1
  bridgeDropV: number;
  rectifiedPeakV: number;
  rippleFreqHz: number;
  rippleVpp: number;
  unregMinV: number;
  unregAvgV: number;
  bridgeLossW: number;

  // Regulator LM7812
  dropoutMarginV: number;
  isRegulating: boolean;
  outputAvgV: number;
  outputMinV: number;
  outputMaxV: number;
  outputRippleVpp: number;
  regulatorPowerW: number;
  regulatorOverheat: boolean;

  // Load (Bulb)
  loadResistanceOhm: number;
  loadCurrentA: number;
  loadPowerW: number;
  voltageRatio: number;
  bulbBrightness: number;       // 0 to 1.6 visual intensity
  bulbTempState: 'off' | 'dim' | 'normal' | 'bright' | 'overvoltage' | 'burned';
  willBurnBulb: boolean;
  willBlowFuse: boolean;

  // Fault visuals
  smokeTarget: 'none' | 'fuse' | 'transformer' | 'bridge' | 'cap1' | 'regulator' | 'bulb';
  smokeIntensity: number;       // 0 to 1
  fireIntensity: number;        // 0 to 1
  regulatorHeatGlow: number;    // 0 to 1
  diodeHeatGlow: number;        // 0 to 1
  transformerHeatGlow: number;  // 0 to 1
  fuseGlow: number;             // 0 to 1

  // Summary status
  overallState: 'off' | 'normal' | 'warning' | 'fault' | 'damaged';
  headline: string;
  detail: string;
  steps: CalculationStep[];
}

export const FAULT_INFO: Record<
  FaultMode,
  { label: string; shortLabel: string; description: string }
> = {
  none: {
    label: 'Normal operation',
    shortLabel: 'Normal',
    description: 'All components connected with proper polarity and intact insulation.',
  },
  fuse_open: {
    label: 'Blown fuse',
    shortLabel: 'Blown fuse',
    description: 'Open filament inside the primary fuse breaks the 230 V AC mains path.',
  },
  short_load: {
    label: 'Shorted bulb load',
    shortLabel: 'Short load',
    description: 'Bulb terminals bridged (0.1 Ω). Heavy fault current overloads regulator and fuse.',
  },
  reg_short: {
    label: 'Shorted LM7812',
    shortLabel: 'Reg short',
    description: 'Internal IN-to-OUT short bypasses regulation, sending full capacitor voltage to the bulb.',
  },
  cap_reversed: {
    label: 'Reversed C1 polarity',
    shortLabel: 'Reversed C1',
    description: '2200 µF electrolytic installed backwards — rapid heating, venting smoke, and fire.',
  },
  diode_open: {
    label: 'Open 1N4007 diode',
    shortLabel: 'Open diode',
    description: 'One bridge diode fails open, forcing half-wave rectification and doubling ripple.',
  },
  transformer_short: {
    label: 'Transformer short',
    shortLabel: 'Tx short',
    description: 'Shorted winding turns overheat the iron core, emitting thick smoke and flames.',
  },
};

const SQRT2 = Math.SQRT2;
const REGULATOR_DROPOUT_V = 2.0;
const REGULATOR_QUIESCENT_A = 0.005;
const TRANSFORMER_EFFICIENCY = 0.85;
const BULB_BURNOUT_RATIO = 1.25; // >15.0 V on a 12 V bulb
const BULB_OVER_WARN_RATIO = 1.12;

export function calculateCircuit(
  params: CircuitParams,
  damage: DamageState
): CircuitReadings {
  const {
    acVoltageRms,
    acFrequency,
    fuseRatingA,
    transformerSecVrms,
    diodeDropV,
    filterCapUf,
    regulatorVout,
    outputCapUf,
    decouplingCapUf,
    bulbRatedV,
    bulbRatedW,
    powerOn,
    fault,
  } = params;

  const nominalTurnsRatio = 230 / Math.max(1, transformerSecVrms);
  const secondaryRmsV = acVoltageRms / nominalTurnsRatio;
  const secondaryPeakV = secondaryRmsV * SQRT2;
  const bridgeDropV = 2 * diodeDropV;
  const nominalRectPeakV = Math.max(0, secondaryPeakV - bridgeDropV);

  const loadResistanceOhm = (bulbRatedV * bulbRatedV) / Math.max(0.5, bulbRatedW);
  const c1Farads = Math.max(1, filterCapUf) * 1e-6;
  const rippleFreqHz = fault === 'diode_open' ? acFrequency : 2 * acFrequency;

  const fuseIsOpen = damage.fuseBlown || fault === 'fuse_open';
  const bulbIsOpen = damage.bulbBurned;
  const capIsDamaged = damage.capBurst;

  // Power off or fuse blown: zero secondary energy
  if (!powerOn || fuseIsOpen) {
    const reason = !powerOn
      ? 'Mains switch is off'
      : damage.fuseBlown
        ? 'Primary fuse blew from overcurrent'
        : 'Fuse filament is open';

    const steps = buildSteps({
      acVoltageRms,
      acFrequency,
      nominalTurnsRatio,
      secondaryRmsV: 0,
      secondaryPeakV: 0,
      diodeDropV,
      rectifiedPeakV: 0,
      filterCapUf,
      rippleFreqHz,
      rippleVpp: 0,
      unregMinV: 0,
      unregAvgV: 0,
      regulatorVout,
      outputAvgV: 0,
      dropoutMarginV: -regulatorVout - REGULATOR_DROPOUT_V,
      isRegulating: false,
      regulatorPowerW: 0,
      loadResistanceOhm,
      loadCurrentA: 0,
      loadPowerW: 0,
      primaryCurrentA: 0,
      fuseRatingA,
      outputCapUf,
      decouplingCapUf,
      bulbRatedV,
      fault,
      fuseIsOpen,
      bulbIsOpen,
    });

    return {
      turnsRatio: nominalTurnsRatio,
      secondaryRmsV: 0,
      secondaryPeakV: 0,
      primaryCurrentA: 0,
      primaryPowerW: 0,
      bridgeDropV,
      rectifiedPeakV: 0,
      rippleFreqHz,
      rippleVpp: 0,
      unregMinV: 0,
      unregAvgV: 0,
      bridgeLossW: 0,
      dropoutMarginV: -regulatorVout - REGULATOR_DROPOUT_V,
      isRegulating: false,
      outputAvgV: 0,
      outputMinV: 0,
      outputMaxV: 0,
      outputRippleVpp: 0,
      regulatorPowerW: 0,
      regulatorOverheat: false,
      loadResistanceOhm,
      loadCurrentA: 0,
      loadPowerW: 0,
      voltageRatio: 0,
      bulbBrightness: 0,
      bulbTempState: bulbIsOpen ? 'burned' : 'off',
      willBurnBulb: false,
      willBlowFuse: false,
      smokeTarget: damage.capBurst
        ? 'cap1'
        : damage.transformerDamaged
          ? 'transformer'
          : damage.bulbBurned
            ? 'bulb'
            : fuseIsOpen && damage.fuseBlown
              ? 'fuse'
              : 'none',
      smokeIntensity: damage.capBurst || damage.transformerDamaged ? 0.55 : damage.bulbBurned ? 0.2 : damage.fuseBlown ? 0.15 : 0,
      fireIntensity: 0,
      regulatorHeatGlow: 0,
      diodeHeatGlow: 0,
      transformerHeatGlow: 0,
      fuseGlow: 0,
      overallState: fuseIsOpen ? 'damaged' : 'off',
      headline: !powerOn ? 'Power off' : 'Fuse open — no output',
      detail: reason,
      steps,
    };
  }

  // Active powered calculations
  let rectifiedPeakV = nominalRectPeakV;
  let effectiveLoadR = bulbIsOpen ? 1e7 : loadResistanceOhm;
  let smokeTarget: CircuitReadings['smokeTarget'] = 'none';
  let smokeIntensity = 0;
  let fireIntensity = 0;
  let regulatorHeatGlow = 0;
  let diodeHeatGlow = 0;
  let transformerHeatGlow = 0;
  let fuseGlow = 0;
  let willBurnBulb = false;
  let willBlowFuse = false;

  // Special fault impedance adjustments
  if (fault === 'short_load') {
    effectiveLoadR = 0.25;
  } else if (fault === 'cap_reversed') {
    // Reversed electrolytic draws heavy fault leakage current
    rectifiedPeakV = Math.max(0, nominalRectPeakV * 0.48);
  } else if (fault === 'transformer_short') {
    rectifiedPeakV = nominalRectPeakV * 0.35;
  }

  // Determine ideal unregulated DC & ripple iteratively (3 fast passes for accuracy)
  let outputAvgV = 0;
  let outputMinV = 0;
  let outputMaxV = 0;
  let outputRippleVpp = 0;
  let loadCurrentA = 0;
  let rippleVpp = 0;
  let unregMinV = rectifiedPeakV;
  let unregAvgV = rectifiedPeakV;
  let isRegulating = false;
  let dropoutMarginV = 0;

  const regShorted = fault === 'reg_short' || damage.regulatorDamaged;

  for (let i = 0; i < 4; i++) {
    // For short load, LM7812 internally current-limits around ~1.8 A
    if (fault === 'short_load') {
      loadCurrentA = regShorted ? Math.min(8.5, rectifiedPeakV / 0.4) : 1.8;
    } else if (bulbIsOpen) {
      loadCurrentA = 0;
    } else if (regShorted) {
      loadCurrentA = unregAvgV / effectiveLoadR;
    } else {
      loadCurrentA = outputAvgV > 0 ? outputAvgV / effectiveLoadR : Math.min(regulatorVout, Math.max(0, rectifiedPeakV - REGULATOR_DROPOUT_V)) / effectiveLoadR;
    }

    const totalCapCurrentA =
      loadCurrentA +
      (fault === 'cap_reversed' ? 2.4 : 0) +
      (regShorted ? 0 : REGULATOR_QUIESCENT_A);

    rippleVpp = Math.min(rectifiedPeakV * 0.92, totalCapCurrentA / (rippleFreqHz * c1Farads));
    unregMinV = Math.max(0, rectifiedPeakV - rippleVpp);
    unregAvgV = Math.max(0, rectifiedPeakV - rippleVpp * 0.5);

    if (regShorted) {
      isRegulating = false;
      outputMaxV = rectifiedPeakV;
      outputMinV = unregMinV;
      outputAvgV = unregAvgV;
      outputRippleVpp = rippleVpp;
      dropoutMarginV = 0;
    } else {
      dropoutMarginV = unregMinV - (regulatorVout + REGULATOR_DROPOUT_V);
      if (fault === 'short_load') {
        isRegulating = false;
        outputAvgV = loadCurrentA * effectiveLoadR;
        outputMinV = outputAvgV * 0.85;
        outputMaxV = outputAvgV * 1.15;
        outputRippleVpp = outputMaxV - outputMinV;
      } else if (dropoutMarginV >= 0) {
        isRegulating = true;
        outputAvgV = regulatorVout;
        outputMinV = regulatorVout;
        outputMaxV = regulatorVout;
        // LM7812 ripple rejection ~65 dB (~1/1778), further smoothed by C2 & C3
        const capDamping = Math.max(0.35, Math.min(1.5, 10 / Math.max(1, outputCapUf)));
        outputRippleVpp = (rippleVpp / 1778) * capDamping;
      } else {
        isRegulating = false;
        const maxOut = Math.min(regulatorVout, Math.max(0, rectifiedPeakV - REGULATOR_DROPOUT_V));
        const minOut = Math.min(regulatorVout, Math.max(0, unregMinV - REGULATOR_DROPOUT_V));
        outputMaxV = maxOut;
        outputMinV = minOut;
        outputAvgV = (maxOut + minOut) * 0.5;
        outputRippleVpp = Math.max(0, maxOut - minOut);
      }
    }
  }

  // Recompute exact final load current and power from settled outputAvgV
  if (bulbIsOpen) {
    loadCurrentA = 0;
  } else if (fault === 'short_load') {
    loadCurrentA = regShorted ? 6.5 : 1.85;
  } else {
    loadCurrentA = outputAvgV / effectiveLoadR;
  }

  const loadPowerW = fault === 'short_load' ? loadCurrentA * outputAvgV : outputAvgV * loadCurrentA;
  const regDropV = Math.max(0, unregAvgV - outputAvgV);
  const regulatorPowerW = regShorted
    ? 0.08 * loadCurrentA * loadCurrentA
    : regDropV * loadCurrentA + unregAvgV * REGULATOR_QUIESCENT_A;

  const extraFaultPowerW =
    fault === 'cap_reversed' ? 28 : fault === 'transformer_short' ? 140 : 0;

  const bridgeCurrentA = loadCurrentA + (fault === 'cap_reversed' ? 2.4 : 0) + REGULATOR_QUIESCENT_A;
  const bridgeLossW = bridgeDropV * bridgeCurrentA * (fault === 'diode_open' ? 1.3 : 1.0);

  const secondaryPowerW = unregAvgV * bridgeCurrentA + bridgeLossW + extraFaultPowerW;
  const primaryPowerW = secondaryPowerW / TRANSFORMER_EFFICIENCY;
  const primaryCurrentA = primaryPowerW / Math.max(10, acVoltageRms);

  // Overstress checks
  const voltageRatio = outputAvgV / Math.max(0.5, bulbRatedV);
  const peakRatio = outputMaxV / Math.max(0.5, bulbRatedV);
  willBurnBulb = !bulbIsOpen && fault !== 'short_load' && peakRatio > BULB_BURNOUT_RATIO;
  willBlowFuse = primaryCurrentA > fuseRatingA * 1.05;

  const regulatorOverheat = regulatorPowerW > 5.5;

  // Bulb visual state & brightness curve
  let bulbBrightness = 0;
  let bulbTempState: CircuitReadings['bulbTempState'] = 'normal';

  if (bulbIsOpen) {
    bulbBrightness = 0;
    bulbTempState = 'burned';
  } else if (fault === 'short_load' || outputAvgV < 0.8) {
    bulbBrightness = 0;
    bulbTempState = 'off';
  } else if (voltageRatio < 0.72) {
    bulbBrightness = Math.pow(voltageRatio, 1.8) * 0.95;
    bulbTempState = 'dim';
  } else if (voltageRatio <= BULB_OVER_WARN_RATIO) {
    bulbBrightness = Math.pow(voltageRatio, 1.55) * 0.95;
    bulbTempState = voltageRatio > 1.05 ? 'bright' : 'normal';
  } else {
    bulbBrightness = Math.min(1.85, Math.pow(voltageRatio, 1.55) * 1.05);
    bulbTempState = 'overvoltage';
  }

  // Fault smoke, fire, and thermal glows
  if (fault === 'transformer_short') {
    smokeTarget = 'transformer';
    smokeIntensity = 1.0;
    fireIntensity = 0.95;
    transformerHeatGlow = 1.0;
    fuseGlow = 0.9;
  } else if (fault === 'cap_reversed' || capIsDamaged) {
    smokeTarget = 'cap1';
    smokeIntensity = 1.0;
    fireIntensity = 0.8;
    diodeHeatGlow = 0.5;
    transformerHeatGlow = 0.35;
    fuseGlow = Math.min(1, primaryCurrentA / Math.max(0.1, fuseRatingA));
  } else if (fault === 'short_load') {
    smokeTarget = 'regulator';
    smokeIntensity = 0.9;
    fireIntensity = 0.4;
    regulatorHeatGlow = 1.0;
    diodeHeatGlow = 0.65;
    fuseGlow = Math.min(1, primaryCurrentA / Math.max(0.1, fuseRatingA));
  } else if (fault === 'reg_short') {
    smokeTarget = bulbIsOpen ? 'bulb' : 'regulator';
    smokeIntensity = bulbIsOpen ? 0.55 : 0.7;
    fireIntensity = bulbIsOpen ? 0 : 0.25;
    regulatorHeatGlow = 0.65;
  } else if (fault === 'diode_open') {
    smokeTarget = 'bridge';
    smokeIntensity = 0.45;
    diodeHeatGlow = 0.8;
  } else if (bulbIsOpen) {
    smokeTarget = 'bulb';
    smokeIntensity = 0.28;
  } else if (regulatorOverheat) {
    smokeTarget = 'regulator';
    smokeIntensity = Math.min(0.8, (regulatorPowerW - 5.0) / 8.0);
    regulatorHeatGlow = Math.min(1, (regulatorPowerW - 4.5) / 8.0);
  } else if (primaryCurrentA > fuseRatingA * 0.75) {
    fuseGlow = Math.min(1, (primaryCurrentA - fuseRatingA * 0.7) / (fuseRatingA * 0.5));
  }

  // Overall status headline
  let overallState: CircuitReadings['overallState'] = 'normal';
  let headline = `${outputAvgV.toFixed(2)} V DC · Normal`;
  let detail = isRegulating
    ? `LM7812 regulating cleanly with ${(dropoutMarginV).toFixed(2)} V headroom.`
    : `Input dropped below regulation headroom — output follows C1 voltage.`;

  if (fault !== 'none') {
    overallState = 'fault';
    if (fault === 'short_load') {
      headline = 'Fault: Shorted load';
      detail = `Current limited at ${loadCurrentA.toFixed(2)} A; LM7812 dissipates ${regulatorPowerW.toFixed(1)} W.`;
    } else if (fault === 'reg_short') {
      headline = bulbIsOpen ? 'Bulb burned out (Reg short)' : 'Fault: Regulator shorted';
      detail = `Unregulated ${outputAvgV.toFixed(1)} V hits the ${bulbRatedV} V bulb directly.`;
    } else if (fault === 'cap_reversed') {
      headline = 'Fault: C1 reversed polarity';
      detail = 'Filter capacitor overheating and venting smoke — switch off or reset!';
    } else if (fault === 'diode_open') {
      headline = 'Fault: Open diode (half-wave)';
      detail = `Ripple frequency dropped to ${rippleFreqHz} Hz; ripple rose to ${rippleVpp.toFixed(2)} Vpp.`;
    } else if (fault === 'transformer_short') {
      headline = 'Fault: Transformer short';
      detail = `Primary surges to ${primaryCurrentA.toFixed(2)} A — winding overheating.`;
    }
  } else if (bulbIsOpen) {
    overallState = 'damaged';
    headline = 'Bulb burned out';
    detail = `Voltage exceeded ${(bulbRatedV * BULB_BURNOUT_RATIO).toFixed(1)} V limit. Lower voltage and reset.`;
  } else if (willBlowFuse) {
    overallState = 'warning';
    headline = 'Overcurrent — fuse at risk';
    detail = `Primary draws ${primaryCurrentA.toFixed(2)} A above ${fuseRatingA.toFixed(2)} A fuse rating.`;
  } else if (willBurnBulb) {
    overallState = 'warning';
    headline = 'Overvoltage — bulb burning out';
    detail = `${outputAvgV.toFixed(2)} V exceeds ${bulbRatedV} V bulb safe limit.`;
  } else if (regulatorOverheat) {
    overallState = 'warning';
    headline = 'Regulator running hot';
    detail = `LM7812 dissipates ${regulatorPowerW.toFixed(2)} W; heatsink is overheating.`;
  } else if (!isRegulating) {
    overallState = 'warning';
    headline = 'Dropout — output below target';
    detail = `Unregulated min ${unregMinV.toFixed(2)} V is below ${(regulatorVout + REGULATOR_DROPOUT_V).toFixed(1)} V needed.`;
  }

  const steps = buildSteps({
    acVoltageRms,
    acFrequency,
    nominalTurnsRatio,
    secondaryRmsV,
    secondaryPeakV,
    diodeDropV,
    rectifiedPeakV,
    filterCapUf,
    rippleFreqHz,
    rippleVpp,
    unregMinV,
    unregAvgV,
    regulatorVout,
    outputAvgV,
    dropoutMarginV,
    isRegulating,
    regulatorPowerW,
    loadResistanceOhm,
    loadCurrentA,
    loadPowerW,
    primaryCurrentA,
    fuseRatingA,
    outputCapUf,
    decouplingCapUf,
    bulbRatedV,
    fault,
    fuseIsOpen,
    bulbIsOpen,
  });

  return {
    turnsRatio: nominalTurnsRatio,
    secondaryRmsV,
    secondaryPeakV,
    primaryCurrentA,
    primaryPowerW,
    bridgeDropV,
    rectifiedPeakV,
    rippleFreqHz,
    rippleVpp,
    unregMinV,
    unregAvgV,
    bridgeLossW,
    dropoutMarginV,
    isRegulating,
    outputAvgV,
    outputMinV,
    outputMaxV,
    outputRippleVpp,
    regulatorPowerW,
    regulatorOverheat,
    loadResistanceOhm,
    loadCurrentA,
    loadPowerW,
    voltageRatio,
    bulbBrightness,
    bulbTempState,
    willBurnBulb,
    willBlowFuse,
    smokeTarget,
    smokeIntensity,
    fireIntensity,
    regulatorHeatGlow,
    diodeHeatGlow,
    transformerHeatGlow,
    fuseGlow,
    overallState,
    headline,
    detail,
    steps,
  };
}

interface StepInput {
  acVoltageRms: number;
  acFrequency: number;
  nominalTurnsRatio: number;
  secondaryRmsV: number;
  secondaryPeakV: number;
  diodeDropV: number;
  rectifiedPeakV: number;
  filterCapUf: number;
  rippleFreqHz: number;
  rippleVpp: number;
  unregMinV: number;
  unregAvgV: number;
  regulatorVout: number;
  outputAvgV: number;
  dropoutMarginV: number;
  isRegulating: boolean;
  regulatorPowerW: number;
  loadResistanceOhm: number;
  loadCurrentA: number;
  loadPowerW: number;
  primaryCurrentA: number;
  fuseRatingA: number;
  outputCapUf: number;
  decouplingCapUf: number;
  bulbRatedV: number;
  fault: FaultMode;
  fuseIsOpen: boolean;
  bulbIsOpen: boolean;
}

function buildSteps(s: StepInput): CalculationStep[] {
  const c1mF = s.filterCapUf / 1000;
  return [
    {
      id: 'turns',
      label: 'Transformer ratio',
      formula: 'n = Vp / Vs(rated)',
      substitution: `230 / ${(230 / s.nominalTurnsRatio).toFixed(1)}`,
      result: `${s.nominalTurnsRatio.toFixed(2)} : 1`,
      status: 'normal',
    },
    {
      id: 'sec_rms',
      label: 'Secondary RMS voltage',
      formula: 'Vs = Vp / n',
      substitution: s.fuseIsOpen ? 'Open primary' : `${s.acVoltageRms.toFixed(0)} / ${s.nominalTurnsRatio.toFixed(2)}`,
      result: `${s.secondaryRmsV.toFixed(2)} V`,
      status: s.fuseIsOpen ? 'danger' : 'normal',
    },
    {
      id: 'sec_peak',
      label: 'Secondary peak voltage',
      formula: 'Vp,sec = Vs × √2',
      substitution: `${s.secondaryRmsV.toFixed(2)} × 1.414`,
      result: `${s.secondaryPeakV.toFixed(2)} V`,
      status: 'normal',
    },
    {
      id: 'rect_peak',
      label: 'Bridge DC peak',
      formula: 'Vdc,pk = Vp,sec − 2·Vd',
      substitution: `${s.secondaryPeakV.toFixed(2)} − 2(${s.diodeDropV.toFixed(2)})`,
      result: `${s.rectifiedPeakV.toFixed(2)} V`,
      status: s.fault === 'diode_open' || s.fault === 'cap_reversed' ? 'danger' : 'normal',
      note: s.fault === 'diode_open' ? 'Half-wave fault active (50% duty)' : undefined,
    },
    {
      id: 'rload',
      label: 'Bulb resistance',
      formula: 'RL = Vrated² / Prated',
      substitution: `${s.bulbRatedV.toFixed(1)}² / ${(s.bulbRatedV * s.bulbRatedV / s.loadResistanceOhm).toFixed(1)}`,
      result: `${s.loadResistanceOhm.toFixed(1)} Ω`,
      status: s.bulbIsOpen ? 'danger' : 'normal',
      note: s.bulbIsOpen ? 'Filament open (burned out)' : undefined,
    },
    {
      id: 'ripple',
      label: 'C1 ripple (peak-to-peak)',
      formula: 'Vr(pp) = IL / (fr × C1)',
      substitution: `${s.loadCurrentA.toFixed(3)} / (${s.rippleFreqHz} × ${(s.filterCapUf * 1e-6).toFixed(4)})`,
      result: `${s.rippleVpp.toFixed(2)} Vpp`,
      status: s.rippleVpp > 4.5 ? 'warn' : 'normal',
      note: `fr = ${s.rippleFreqHz} Hz · C1 = ${c1mF.toFixed(2)} mF`,
    },
    {
      id: 'vin_min',
      label: 'LM7812 min input',
      formula: 'Vin,min = Vdc,pk − Vr(pp)',
      substitution: `${s.rectifiedPeakV.toFixed(2)} − ${s.rippleVpp.toFixed(2)}`,
      result: `${s.unregMinV.toFixed(2)} V`,
      status: !s.isRegulating && !s.fuseIsOpen && !s.bulbIsOpen ? 'warn' : 'normal',
      note: `Needs ≥ ${(s.regulatorVout + 2).toFixed(1)} V for clean regulation`,
    },
    {
      id: 'vout',
      label: 'Regulated output voltage',
      formula: s.fault === 'reg_short' ? 'Shorted IN → OUT' : 'Vout ≈ Vreg (when Vin ≥ Vreg + 2)',
      substitution:
        s.fuseIsOpen
          ? 'No input'
          : s.fault === 'reg_short'
            ? `≈ ${s.unregAvgV.toFixed(2)} V unregulated`
            : s.isRegulating
              ? `Margin +${s.dropoutMarginV.toFixed(2)} V`
              : `Dropout (${s.unregMinV.toFixed(2)} − 2.0)`,
      result: `${s.outputAvgV.toFixed(2)} V`,
      status:
        s.outputAvgV > s.bulbRatedV * BULB_BURNOUT_RATIO
          ? 'danger'
          : !s.isRegulating && !s.fuseIsOpen && !s.bulbIsOpen
            ? 'warn'
            : 'normal',
    },
    {
      id: 'iload',
      label: 'Load current',
      formula: 'IL = Vout / RL',
      substitution: s.bulbIsOpen
        ? 'Open circuit'
        : s.fault === 'short_load'
          ? 'Short circuit (current limit)'
          : `${s.outputAvgV.toFixed(2)} / ${s.loadResistanceOhm.toFixed(1)}`,
      result: `${s.loadCurrentA.toFixed(3)} A`,
      status: s.fault === 'short_load' ? 'danger' : 'normal',
    },
    {
      id: 'pload',
      label: 'Bulb power',
      formula: 'PL = Vout × IL',
      substitution: `${s.outputAvgV.toFixed(2)} × ${s.loadCurrentA.toFixed(3)}`,
      result: `${s.loadPowerW.toFixed(2)} W`,
      status: s.outputAvgV > s.bulbRatedV * BULB_OVER_WARN_RATIO ? 'warn' : 'normal',
    },
    {
      id: 'preg',
      label: 'LM7812 heat loss',
      formula: 'Preg = (Vin,avg − Vout) × IL',
      substitution: `(${s.unregAvgV.toFixed(2)} − ${s.outputAvgV.toFixed(2)}) × ${s.loadCurrentA.toFixed(3)}`,
      result: `${s.regulatorPowerW.toFixed(2)} W`,
      status: s.regulatorPowerW > 5.5 ? 'danger' : s.regulatorPowerW > 3.8 ? 'warn' : 'normal',
      note: `C2 = ${s.outputCapUf} µF · C3 = ${s.decouplingCapUf.toFixed(2)} µF`,
    },
    {
      id: 'ipri',
      label: 'Primary current (est.)',
      formula: 'Ip = Psec / (η × Vp)',
      substitution: `η = 0.85 · Fuse = ${s.fuseRatingA.toFixed(2)} A`,
      result: `${s.primaryCurrentA.toFixed(3)} A`,
      status: s.primaryCurrentA > s.fuseRatingA ? 'danger' : s.primaryCurrentA > s.fuseRatingA * 0.75 ? 'warn' : 'normal',
    },
  ];
}
