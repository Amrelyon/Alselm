import {
  ArrowRight,
  BookOpen,
  Building2,
  Compass,
  Crown,
  Gavel,
  Globe,
  Home,
  IdCard,
  Landmark,
  Layers,
  Map as MapIcon,
  MapPin,
  Scale,
  Shield,
  Users,
  Vote,
} from 'lucide-react';
import { GovernanceLevel, LEVEL_ORDER, LEVEL_SPECS } from '../types/governance';
import { MAP_PIN_LEGEND } from './WorldGovernanceMap';

interface PlatformGuideViewProps {
  aliradaPoints?: number;
  onNavigateMap: () => void;
  onNavigateProfile: () => void;
  onNavigateDirector: () => void;
  onNavigateLevel: (level: GovernanceLevel) => void;
}

const LEVEL_ICONS: Record<GovernanceLevel, typeof Globe> = {
  global: Globe,
  national: Landmark,
  city: MapPin,
  district: Layers,
  family: Home,
};

const QUICK_START_STEPS = [
  {
    step: '01',
    title: 'Sign In & Receive Your Universal ID',
    summary:
      'Sign in with Google to receive your permanent Universal ID (ALS-XXXX-XXXX). It uniquely identifies your votes, proposals, entities, and leadership candidacies across the entire platform.',
    ctaLabel: 'Open Profile & ID',
    action: 'profile' as const,
  },
  {
    step: '02',
    title: 'Set Your 4 Belongings on Google Maps',
    summary:
      'Link your Country, City, District, and Family. Areas register with real Google Maps territory boundaries so citizens can find each other and elect local representatives.',
    ctaLabel: 'Set Belongings',
    action: 'profile' as const,
  },
  {
    step: '03',
    title: 'Explore Pins, Vote & Change Votes Anytime',
    summary:
      'Browse Courts, Territories, and Department Entities on the World Map. Vote on Majority Laws, Sovereign Laws, Court rulings, and Leader elections — you can update your vote whenever you want.',
    ctaLabel: 'Open World Map',
    action: 'map' as const,
  },
  {
    step: '04',
    title: 'Participate, Pin Entities, or Run for Leader',
    summary:
      'Use the Participation Director for step-by-step civic actions: file a Court Case, propose a Law, launch a Department Entity, join Civic Force, or run for Leader via 60 pts Alirada C2P.',
    ctaLabel: 'Start Participating',
    action: 'director' as const,
  },
];

export function PlatformGuideView({
  aliradaPoints = 60,
  onNavigateMap,
  onNavigateProfile,
  onNavigateDirector,
  onNavigateLevel,
}: PlatformGuideViewProps) {
  const triggerAction = (action: 'map' | 'profile' | 'director') => {
    if (action === 'map') onNavigateMap();
    else if (action === 'profile') onNavigateProfile();
    else onNavigateDirector();
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      {/* Guide Header */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 sm:p-7 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37]">
              <BookOpen className="w-4 h-4" />
              <span>Simple Platform Guide</span>
            </div>
            <h1 className="font-cinzel text-2xl sm:text-3xl font-bold text-stone-900 dark:text-[#F4E7C1]">
              How Alselm Works
            </h1>
            <p className="text-sm text-stone-600 dark:text-stone-300 max-w-2xl leading-relaxed">
              Alselm organizes civic cooperation across five clear tiers — from Global down to Family — combining interactive Google Maps territories, changeable majority voting, department entities, and courts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onNavigateMap}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs transition-colors cursor-pointer"
            >
              <MapIcon className="w-3.5 h-3.5" />
              <span>Explore Map</span>
            </button>
            <button
              type="button"
              onClick={onNavigateDirector}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-stone-800 font-semibold text-xs transition-colors cursor-pointer"
            >
              <Compass className="w-3.5 h-3.5" />
              <span>Participate</span>
            </button>
          </div>
        </div>
      </div>

      {/* 4-Step Quick Start */}
      <section className="space-y-3">
        <div className="space-y-0.5">
          <h2 className="font-cinzel text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
            1. Quick Start in Four Steps
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Follow these steps to join your local communities and take part immediately.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          {QUICK_START_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-xs font-bold text-[#9A740B] dark:text-[#D4AF37] tabular-nums">
                    STEP {item.step}
                  </span>
                </div>
                <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                  {item.title}
                </h3>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                  {item.summary}
                </p>
              </div>
              <button
                type="button"
                onClick={() => triggerAction(item.action)}
                className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] hover:underline cursor-pointer"
              >
                <span>{item.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Map Pin Colors Guide */}
      <section className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 sm:p-6 space-y-4">
        <div className="space-y-1">
          <h2 className="font-cinzel text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
            2. Understanding Map Pin Colors
          </h2>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300">
            Every pin on the World Map uses a dedicated color so you can tell Courts, unpinned Territories, and each Entity Department apart at a glance. Hover over or tap any pin to preview its details card.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {MAP_PIN_LEGEND.map((item) => (
            <div
              key={item.id}
              className="flex items-start gap-3 p-3.5 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-[#0F131C]"
            >
              <span
                className="w-5 h-5 rounded-full shrink-0 border-2 mt-0.5 flex items-center justify-center"
                style={{
                  backgroundColor: item.background,
                  borderColor: item.borderColor,
                }}
                aria-hidden="true"
              >
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: item.glyphColor }}
                />
              </span>
              <div className="space-y-0.5 min-w-0">
                <div className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                  {item.label}
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-400 leading-relaxed">
                  {item.description}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* The 5 Governance Levels */}
      <section className="space-y-3">
        <div className="space-y-0.5">
          <h2 className="font-cinzel text-lg sm:text-xl font-semibold text-stone-900 dark:text-stone-100">
            3. The Five Governance Levels
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            Higher levels pass Majority Laws down to lower levels, while Sovereign Laws can only be written inside the level they govern.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {LEVEL_ORDER.map((lvl) => {
            const spec = LEVEL_SPECS[lvl];
            const Icon = LEVEL_ICONS[lvl];
            return (
              <div
                key={lvl}
                className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-4 sm:p-5 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-2">
                      <Icon className="w-4 h-4 text-[#C59B27] dark:text-[#D4AF37]" />
                      <h3 className="font-cinzel text-base font-semibold text-stone-900 dark:text-stone-100">
                        {spec.label}
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] text-stone-500 dark:text-stone-400 tabular-nums">
                      Tier {spec.rank} / 5
                    </span>
                  </div>
                  <div className="space-y-1 text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                    <div>
                      <span className="font-semibold text-stone-800 dark:text-stone-200">Leader elected by:</span>{' '}
                      {spec.leaderElectorate}
                    </div>
                    <div>
                      <span className="font-semibold text-stone-800 dark:text-stone-200">Majority Law:</span>{' '}
                      {spec.majorityOrigin}
                    </div>
                    <div>
                      <span className="font-semibold text-stone-800 dark:text-stone-200">Court:</span>{' '}
                      {spec.courtComposition}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigateLevel(lvl)}
                  className="self-start inline-flex items-center gap-1.5 text-xs font-semibold text-[#9A740B] dark:text-[#D4AF37] hover:underline cursor-pointer"
                >
                  <span>Open {spec.shortLabel} Workspace</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* Key Rules at a Glance */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-sm font-cinzel font-semibold text-[#9A740B] dark:text-[#D4AF37]">
            <Gavel className="w-4 h-4" />
            <span>Territories vs. Elected Court Pins</span>
          </div>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            When a Country, City, or District is added from Google Maps, it appears first as a Territory (slate pin) with its geographic boundary. Once citizens elect a Leader for that area, the Leader uses the Court tab to pin the area&apos;s Gold Court inside that boundary.
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-sm font-cinzel font-semibold text-[#9A740B] dark:text-[#D4AF37]">
            <Building2 className="w-4 h-4" />
            <span>Departments, Entities &amp; Civic Force</span>
          </div>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            Every level includes four Departments: Govern, Educate, Work, and Social. Any member can pin a real Entity inside a department, invite or approve teammates, and elect an Entity Leader who sits on the local Department council. Civic Force members coordinate enforcement commands and escalate disagreement reports to the level above.
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-sm font-cinzel font-semibold text-[#9A740B] dark:text-[#D4AF37]">
            <Scale className="w-4 h-4" />
            <span>Majority Law vs. Sovereign Law</span>
          </div>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            Majority Laws voted by leaders pass down into lower levels. Sovereign Laws protect a level&apos;s autonomy: only citizens or members of that specific level may create and vote on them — higher levels cannot override them.
          </p>
        </div>

        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-5 space-y-2.5">
          <div className="inline-flex items-center gap-2 text-sm font-cinzel font-semibold text-[#9A740B] dark:text-[#D4AF37]">
            <Vote className="w-4 h-4" />
            <span>Elections, Alirada UID &amp; Platform Funding</span>
          </div>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
            Every citizen must add their Alirada UID number in Profile &amp; Belongings to pay or get paid on platform services. Running as a Level Leader requires a {aliradaPoints} pts Alirada C2P contribution. General Leader funding lives in each level&apos;s Departments tab using Alirada Quick-Pay (Leader UID &amp; Funder UID with no pre-order). Every completed payment is automatically added to the Leader&apos;s funding ledger with its Alirada Receipt / Reference code (no manual confirmation needed, and entries cannot be voided). Elected Leaders can also configure accepted services, Target UID triggers, and percentage allocations across causes including Force Funding so everyone sees exact funded amounts. Voters can switch their choice at any time, and existing Family groups require acceptance from most active members.
          </p>
        </div>
      </section>

      {/* Bottom Helpful Shortcuts */}
      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-[#131720] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-[#D4AF37]/15 text-[#9A740B] dark:text-[#D4AF37] flex items-center justify-center shrink-0">
            <Users className="w-4 h-4" />
          </div>
          <div>
            <div className="text-sm font-semibold text-stone-900 dark:text-stone-100">
              Ready to register your household, district, city, or country?
            </div>
            <div className="text-xs text-stone-500 dark:text-stone-400">
              Open Profile &amp; Belongings to pick your areas directly on Google Maps.
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onNavigateProfile}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#C59B27] hover:bg-[#D4AF37] text-stone-950 font-semibold text-xs cursor-pointer"
          >
            <IdCard className="w-3.5 h-3.5" />
            <span>My Profile &amp; Universal ID</span>
          </button>
          <button
            type="button"
            onClick={onNavigateDirector}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border border-stone-300 dark:border-stone-700 text-stone-800 dark:text-stone-200 font-semibold text-xs cursor-pointer"
          >
            <Shield className="w-3.5 h-3.5" />
            <span>Participation Director</span>
          </button>
        </div>
      </div>
    </div>
  );
}
