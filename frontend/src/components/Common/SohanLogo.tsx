import React from 'react';
import {
  Wrench,
  Hammer,
  Zap,
  Droplets,
  Paintbrush,
  Lock,
  HardHat,
  Layers,
  Cog,
  Bolt,
  Package,
} from 'lucide-react';

export const SOHAN_LOGO_SRC = './assets/sohan-hardware-logo.png';

interface SohanLogoProps {
  variant?: 'hero' | 'full' | 'compact' | 'mark';
  darkBg?: boolean;
  markHeightClass?: string;
}

/**
 * Official Sohan Hardware brand logo using the adapted Navy/Teal logo image asset
 * while preserving aspect ratio (3:2) and high contrast across light/dark surfaces.
 */
export function SohanLogo({
  variant = 'full',
  darkBg = true,
  markHeightClass = 'h-8',
}: SohanLogoProps) {
  if (variant === 'hero') {
    return (
      <div className="flex flex-col items-center select-none">
        <img
          src={SOHAN_LOGO_SRC}
          alt="Sohan Hardware — Pipes, Plumbing, Tools, Fasteners, Steel & Electrical Materials"
          className="w-64 sm:w-72 h-auto object-contain"
        />
      </div>
    );
  }

  return (
    <div className="inline-flex items-center gap-2.5 select-none">
      <div
        className={`inline-flex items-center justify-center shrink-0 rounded-lg bg-white border ${
          darkBg ? 'border-white/90 shadow-xs' : 'border-[#E2E8F0]'
        } p-1`}
      >
        <img
          src={SOHAN_LOGO_SRC}
          alt="Sohan Hardware"
          className={`${markHeightClass} w-auto object-contain block`}
        />
      </div>

      {variant !== 'mark' && (
        <div className="min-w-0 leading-tight">
          <div
            className={`font-extrabold tracking-tight truncate ${
              variant === 'compact' ? 'text-sm' : 'text-base'
            } ${darkBg ? 'text-white' : 'text-[#172B4D]'}`}
          >
            SOHAN <span className={darkBg ? 'text-[#5EEAD4]' : 'text-[#0F766E]'}>HARDWARE</span>
          </div>
          <div
            className={`text-[10px] font-medium truncate ${
              darkBg ? 'text-[#CBD5E1]' : 'text-[#64748B]'
            }`}
          >
            Pipes · Steel · Tools · Materials
          </div>
        </div>
      )}
    </div>
  );
}

export interface CategoryBadgeMeta {
  Icon: React.ElementType;
  bgCls: string;
  textCls: string;
}

/**
 * Resolves a semantic hardware icon and neutral/navy/teal/amber badge style from category name.
 */
export function getCategoryIconMeta(categoryName?: string | null): CategoryBadgeMeta {
  const name = String(categoryName || '').toLowerCase();
  if (name.includes('pipe') || name.includes('plumb') || name.includes('pvc') || name.includes('water') || name.includes('sanitary')) {
    return { Icon: Droplets, bgCls: 'bg-[#F0FDFA] border-[#99F6E4]', textCls: 'text-[#0F766E]' };
  }
  if (name.includes('tool') || name.includes('hammer') || name.includes('wrench')) {
    return { Icon: Hammer, bgCls: 'bg-[#F1F5F9] border-[#CBD5E1]', textCls: 'text-[#172B4D]' };
  }
  if (name.includes('power') || name.includes('drill') || name.includes('machin')) {
    return { Icon: Cog, bgCls: 'bg-[#F1F5F9] border-[#CBD5E1]', textCls: 'text-[#334E68]' };
  }
  if (name.includes('fasten') || name.includes('screw') || name.includes('nut') || name.includes('bolt')) {
    return { Icon: Bolt, bgCls: 'bg-[#FFFBEB] border-[#FDE68A]', textCls: 'text-[#D97706]' };
  }
  if (name.includes('electr') || name.includes('wire') || name.includes('switch')) {
    return { Icon: Zap, bgCls: 'bg-[#FFFBEB] border-[#FDE68A]', textCls: 'text-[#D97706]' };
  }
  if (name.includes('paint') || name.includes('adhes') || name.includes('putty')) {
    return { Icon: Paintbrush, bgCls: 'bg-[#F0FDFA] border-[#99F6E4]', textCls: 'text-[#0F766E]' };
  }
  if (name.includes('lock') || name.includes('door') || name.includes('hinge')) {
    return { Icon: Lock, bgCls: 'bg-[#F1F5F9] border-[#E2E8F0]', textCls: 'text-[#1E293B]' };
  }
  if (name.includes('safety') || name.includes('ppe') || name.includes('helmet')) {
    return { Icon: HardHat, bgCls: 'bg-[#FFFBEB] border-[#FDE68A]', textCls: 'text-[#D97706]' };
  }
  if (name.includes('steel') || name.includes('metal') || name.includes('iron') || name.includes('cement') || name.includes('build')) {
    return { Icon: Layers, bgCls: 'bg-[#F1F5F9] border-[#CBD5E1]', textCls: 'text-[#334E68]' };
  }
  if (name.includes('general') || name.includes('hardware')) {
    return { Icon: Wrench, bgCls: 'bg-[#F0FDFA] border-[#99F6E4]', textCls: 'text-[#0F766E]' };
  }
  return { Icon: Package, bgCls: 'bg-[#F8FAFC] border-[#E2E8F0]', textCls: 'text-[#64748B]' };
}

export function resolveDisplayShopName(shopName?: string | null): string {
  const clean = String(shopName || '').trim();
  if (!clean || clean.toLowerCase() === 'my hardware shop') {
    return 'Sohan Hardware';
  }
  return clean;
}
