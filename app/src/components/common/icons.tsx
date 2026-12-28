import Feather from '@expo/vector-icons/Feather';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { materialIcons } from './material-icon-paths';

/** Icon component signature accepted by beUI's renderIcon / Button icons. */
export type CommonIconProps = { size?: number; color?: ColorValue | undefined };

const FALLBACK = '#8b8f9a';

function fromFeather(name: ComponentProps<typeof Feather>['name']) {
  return function LibraryIcon({ size, color }: CommonIconProps) {
    return (
      <Feather
        name={name}
        size={size ?? 20}
        color={typeof color === 'string' ? color : FALLBACK}
      />
    );
  };
}

function fromMaterial(name: keyof typeof materialIcons) {
  const glyph = materialIcons[name];
  return function MaterialIcon({ size = 20, color }: CommonIconProps) {
    return <Svg width={size} height={size} viewBox="0 0 24 24" accessible={false}>
      <Path d={glyph.path} fill={color ?? glyph.fill} />
    </Svg>;
  };
}

export const BackIcon = fromMaterial('BackIcon');
export const VoiceIcon = fromMaterial('VoiceIcon');
export const SettingsIcon = fromMaterial('SettingsIcon');
export const PlusIcon = fromFeather('plus');
export const ScanIcon = fromMaterial('ScanIcon');
export const ChevronRightIcon = fromMaterial('ChevronRightIcon');
export const ChevronLeftIcon = fromFeather('chevron-left');
export const RefreshIcon = fromMaterial('RefreshIcon');
export const TrashIcon = fromMaterial('TrashIcon');
export const PowerIcon = fromMaterial('PowerIcon');
export const WarningIcon = fromFeather('alert-triangle');
export const CheckIcon = fromFeather('check');
export const CloseIcon = fromFeather('x');
export const ServerIcon = fromFeather('server');
export const ChatIcon = fromMaterial('ChatIcon');
export const WifiIcon = fromFeather('wifi');
export const ClockIcon = fromFeather('clock');
export const DocsIcon = fromFeather('file-text');
export const ImageIcon = fromFeather('image');
export const FolderIcon = fromMaterial('FolderIcon');
export const FolderOpenIcon = fromMaterial('FolderOpenIcon');
export const ChevronDownIcon = fromMaterial('ChevronDownIcon');
export const ChevronUpIcon = fromMaterial('ChevronUpIcon');
export const ExpandCircleDownIcon = fromMaterial('ExpandCircleDownIcon');
export const ExpandCircleUpIcon = fromMaterial('ExpandCircleUpIcon');
export const ShareIcon = fromFeather('share-2');
export const TerminalIcon = fromFeather('terminal');
export const SearchIcon = fromFeather('search');
export const UsersIcon = fromFeather('users');
export function KeyboardIcon({ size = 20, color }: CommonIconProps) {
  return <MaterialIcons name="keyboard" size={size} color={typeof color === 'string' ? color : FALLBACK} />;
}
export const MonitorIcon = fromFeather('monitor');
export const FolderPlusIcon = fromFeather('folder-plus');
export const BellIcon = fromFeather('bell');
export const MousePointerIcon = fromFeather('mouse-pointer');
export const ArrowUpIcon = fromFeather('arrow-up');

export const BranchIcon = fromMaterial('BranchIcon');
export const UsageIcon = fromMaterial('UsageIcon');
export const ThumbUpIcon = fromMaterial('ThumbUpIcon');
export const ThumbDownIcon = fromMaterial('ThumbDownIcon');
export const CopyIcon = fromMaterial('CopyIcon');
export const SelectTextIcon = fromFeather('type');
export const MaximizeIcon = fromFeather('maximize');
export const MinimizeIcon = fromFeather('minimize');
export const PaperclipIcon = fromFeather('paperclip');
export const Volume2Icon = fromFeather('volume-2');
export const VolumeXIcon = fromFeather('volume-x');
export const ToolIcon = fromFeather('tool');

/** PC DSH queue glyphs (16px grid) used by the mobile Queue Dock for parity. */
function iconInk(color: CommonIconProps['color']): string { return typeof color === 'string' ? color : FALLBACK; }

export function QueueIcon({ size = 14, color }: CommonIconProps) {
  const ink = iconInk(color);
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" accessible={false}>
      <Path d="M5 6.75H11" stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M5 9H8" stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M2.37067 11.2497C1.5872 9.89252 1.32042 8.29798 1.61945 6.7597C1.91847 5.22141 2.76317 3.84293 3.99801 2.87809C5.23285 1.91325 6.7747 1.427 8.33964 1.50888C9.90458 1.59076 11.3873 2.23526 12.5147 3.32369C13.6422 4.41232 14.3384 5.8717 14.4751 7.43304C14.6118 8.99438 14.1797 10.5525 13.2585 11.8205C12.3372 13.0885 10.9889 13.9809 9.4617 14.3334C8.18666 14.6277 6.8587 14.529 5.64964 14.0601C5.17095 13.8745 4.76937 13.4929 4.26509 13.3963C3.67389 13.2832 2.95232 13.5595 2.0377 14.3334" stroke={ink} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function QueueEditIcon({ size = 16, color }: CommonIconProps) {
  const ink = iconInk(color);
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" accessible={false}>
      <Path d="M8.85596 2.19971H4.19971C3.09514 2.19971 2.19971 3.09514 2.19971 4.19971V11.8003C2.19971 12.9049 3.09514 13.8003 4.19971 13.8003H11.8003C12.9049 13.8003 13.8003 12.9049 13.8003 11.8003V7.89893" stroke={ink} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M7.7849 8.23878L13.888 2.13574" stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}

export function QueueDeleteIcon({ size = 16, color }: CommonIconProps) {
  const ink = iconInk(color);
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" accessible={false}>
      <Path d="M1.28149 3.88831H14.7187" stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M5.41602 3.88833V2.47962C5.41602 2.29282 5.52492 2.11366 5.71876 1.98157C5.9126 1.84948 6.17551 1.77527 6.44964 1.77527H9.55053C9.82466 1.77527 10.0876 1.84948 10.2814 1.98157C10.4753 2.11366 10.5842 2.29282 10.5842 2.47962V3.88833" stroke={ink} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M2.57349 3.88831L3.19366 13.2943C3.21937 13.5502 3.33952 13.7872 3.53065 13.9593C3.72178 14.1313 3.97016 14.2259 4.22729 14.2246H11.7728C12.0299 14.2259 12.2783 14.1313 12.4694 13.9593C12.6605 13.7872 12.7807 13.5502 12.8064 13.2943L13.4266 3.88831" stroke={ink} strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
      <Path d="M6.44946 6.98926V11.1238" stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
      <Path d="M9.55054 6.98926V11.1238" stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}

export function QueueSteerIcon({ size = 16, color }: CommonIconProps) {
  const ink = iconInk(color);
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16" fill="none" accessible={false}>
      <Path d="M6.97211 1.94476C7.55785 1.35914 8.50767 1.35919 9.09343 1.94476L13.921 6.77228L13.2138 7.47939L8.38632 2.65187C8.19108 2.45682 7.87443 2.45677 7.67922 2.65187L2.74397 7.58711L2.03687 6.88L6.97211 1.94476Z" fill={ink} />
      <Path d="M7.97571 14.5732L8.02421 2.34139" stroke={ink} strokeWidth={1.3} strokeLinecap="round" />
    </Svg>
  );
}
