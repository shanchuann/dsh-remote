import { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Pressable, Text, TextInput, View } from 'react-native';
import * as Haptics from 'expo-haptics';
import Animated, { FadeInDown, ReduceMotion, useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import { useResolveClassNames } from 'uniwind';

import type { ScreenKey, ScreenModifier } from '../../lib/types';
import { SPRING_PRESS } from '../../styles/motion';

type Props = {
  disabled: boolean;
  onText: (text: string) => Promise<void> | void;
  onKey: (key: ScreenKey, modifiers?: ScreenModifier[]) => Promise<void> | void;
};

type KeyProps = {
  label: string;
  onPress: () => void;
  weight?: number;
  active?: boolean;
  disabled?: boolean;
  special?: boolean;
  accessLabel?: string;
};

const DIGITS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'];
const ROW1 = ['q', 'w', 'e', 'r', 't', 'y', 'u', 'i', 'o', 'p'];
const ROW2 = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'l', ';'];
const ROW3 = ['z', 'x', 'c', 'v', 'b', 'n', 'm', ',', '.'];
const SHIFT_DIGITS: Record<string, string> = { '1': '!', '2': '@', '3': '#', '4': '$', '5': '%', '6': '^', '7': '&', '8': '*', '9': '(', '0': ')' };
const SHIFT_PUNCT: Record<string, string> = { ';': ':', ',': '<', '.': '>', '/': '?', "'": '"', '[': '{', ']': '}', '\\': '|', '-': '_', '=': '+' };

function KeyButton({ label, onPress, weight = 1, active = false, disabled = false, special = false, accessLabel }: KeyProps) {
  const scale = useSharedValue(1);
  const pressStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }), [scale]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessLabel ?? label}
      accessibilityState={{ disabled, selected: active }}
      disabled={disabled}
      onPressIn={() => { scale.value = withSpring(0.9, SPRING_PRESS); }}
      onPressOut={() => { scale.value = withSpring(1, SPRING_PRESS); }}
      onPress={() => { if (!disabled) void Haptics.selectionAsync().catch(() => undefined); onPress(); }}
      style={{ flex: weight, flexBasis: 0, opacity: disabled ? 0.35 : 1 }}
    >
      <Animated.View className={'h-9 w-full items-center justify-center rounded-[7px] border ' + (active ? 'border-primary bg-primary' : special ? 'border-border bg-muted/25' : 'border-border bg-surface')} style={pressStyle}>
        <Text className={(active ? 'text-white ' : 'text-foreground ') + (special ? 'text-[11px] font-medium' : 'text-[15px] font-medium')}>
          {label}
        </Text>
      </Animated.View>
    </Pressable>
  );
}

/**
 * Full software keyboard modeled on the Sharkode reference: number row,
 * QWERTY rows, sticky modifiers, function row, arrows and system-IME switch.
 */
export function RemoteKeyboard({ disabled, onText, onKey }: Props) {
  const [shift, setShift] = useState(false);
  const [ctrl, setCtrl] = useState(false);
  const [alt, setAlt] = useState(false);
  const [win, setWin] = useState(false);
  const [fn, setFn] = useState(false);
  const [imeOpen, setImeOpen] = useState(false);
  const [imeText, setImeText] = useState('');
  const { color: mutedColor } = useResolveClassNames('text-muted');
  const muted = typeof mutedColor === 'string' ? mutedColor : undefined;

  const queue = useRef<Promise<void>>(Promise.resolve());
  const pendingText = useRef('');
  const textTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const onTextRef = useRef(onText);
  const onKeyRef = useRef(onKey);
  useEffect(() => { onTextRef.current = onText; }, [onText]);
  useEffect(() => { onKeyRef.current = onKey; }, [onKey]);

  const flushText = useCallback(() => {
    if (textTimer.current !== null) {
      clearTimeout(textTimer.current);
      textTimer.current = null;
    }
    const text = pendingText.current;
    pendingText.current = '';
    if (!text) return;
    queue.current = queue.current.then(() => onTextRef.current(text)).catch(() => undefined);
  }, []);

  const scheduleText = useCallback((text: string) => {
    pendingText.current += text;
    if (textTimer.current === null) {
      textTimer.current = setTimeout(() => { textTimer.current = null; flushText(); }, 45);
    }
  }, [flushText]);

  const pressKey = useCallback((key: ScreenKey, modifiers: ScreenModifier[] = []) => {
    flushText();
    queue.current = queue.current.then(() => onKeyRef.current(key, modifiers)).catch(() => undefined);
  }, [flushText]);

  useEffect(() => () => {
    flushText();
  }, [flushText]);

  const clearModifiers = () => {
    setShift(false);
    setCtrl(false);
    setAlt(false);
    setWin(false);
    setFn(false);
  };

  const modifiers = (includeShift: boolean): ScreenModifier[] => {
    const list: ScreenModifier[] = [];
    if (ctrl) list.push('ctrl');
    if (alt) list.push('alt');
    if (includeShift && shift) list.push('shift');
    if (win) list.push('win');
    return list;
  };

  const hasShortcut = ctrl || alt || win;

  const pressLetter = (letter: string) => {
    if (hasShortcut) pressKey(letter as ScreenKey, modifiers(true));
    else scheduleText(shift ? letter.toUpperCase() : letter);
    clearModifiers();
  };

  const pressDigit = (digit: string) => {
    if (fn) {
      const number = digit === '0' ? 10 : Number(digit);
      pressKey(('f' + number) as ScreenKey, modifiers(true));
    } else if (hasShortcut) {
      pressKey(digit as ScreenKey, modifiers(true));
    } else {
      scheduleText(shift ? SHIFT_DIGITS[digit] ?? digit : digit);
    }
    clearModifiers();
  };

  const pressPunct = (punct: string) => {
    if (hasShortcut) {
      // Host supports letter and digit shortcuts; punctuation is typed normally.
      scheduleText(shift ? SHIFT_PUNCT[punct] ?? punct : punct);
    } else {
      scheduleText(shift ? SHIFT_PUNCT[punct] ?? punct : punct);
    }
    clearModifiers();
  };

  const pressNamed = (key: ScreenKey) => {
    pressKey(key, modifiers(true));
    clearModifiers();
  };

  const pressSpace = () => {
    if (hasShortcut) pressKey('space', modifiers(true));
    else scheduleText(' ');
    clearModifiers();
  };

  const submitIme = () => {
    if (!imeText) return;
    scheduleText(imeText);
    setImeText('');
    flushText();
    Keyboard.dismiss();
    setImeOpen(false);
  };

  if (imeOpen) {
    return (
      <View className="mx-3 mt-2 rounded-[20px] border border-border bg-surface p-3">
        <View className="flex-row items-center justify-between gap-3">
          <Text className="text-sm font-medium text-foreground">中 / 英输入</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="返回遥控键盘" onPress={() => { Keyboard.dismiss(); setImeOpen(false); }} className="min-h-9 justify-center rounded-full border border-border px-3">
            <Text className="text-xs text-primary">返回键盘</Text>
          </Pressable>
        </View>
        <View className="mt-2 flex-row items-center gap-2">
          <TextInput
            autoFocus
            value={imeText}
            onChangeText={setImeText}
            onSubmitEditing={submitIme}
            returnKeyType="send"
            placeholder="用手机输入法输入中文或其他文字"
            placeholderTextColor={muted}
            accessibilityLabel="发送中文或其他文字到电脑"
            className="min-h-11 flex-1 rounded-full border border-border-strong bg-background px-4 text-sm text-foreground"
          />
          <Pressable accessibilityRole="button" accessibilityLabel="发送输入文字" disabled={disabled || imeText.length === 0} onPress={submitIme} className="min-h-11 justify-center rounded-full bg-primary px-4">
            <Text className="text-sm font-medium text-white">发送</Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <Animated.View entering={FadeInDown.duration(170).reduceMotion(ReduceMotion.System)} className="mx-2 mt-1 gap-[3px]" accessibilityLabel="远程电脑自定义键盘">
      <View className="flex-row gap-[3px]">
        {DIGITS.map((digit) => (
          <KeyButton key={digit} label={fn ? 'F' + (digit === '0' ? 10 : digit) : shift ? SHIFT_DIGITS[digit] ?? digit : digit} onPress={() => pressDigit(digit)} disabled={disabled} active={fn} />
        ))}
      </View>
      <View className="flex-row gap-[3px]">
        <KeyButton label="Tab" special weight={1.35} onPress={() => pressNamed('tab')} disabled={disabled} />
        {ROW1.map((letter) => (
          <KeyButton key={letter} label={shift ? letter.toUpperCase() : letter} onPress={() => pressLetter(letter)} disabled={disabled} />
        ))}
      </View>
      <View className="flex-row gap-[3px]">
        <KeyButton label="中/英" special weight={1.55} onPress={() => { clearModifiers(); setImeOpen(true); }} disabled={disabled} accessLabel="切换中文或英文输入" />
        {ROW2.map((letter) => letter === ';' ? (
          <KeyButton key={letter} label={shift ? ':' : ';'} onPress={() => pressPunct(letter)} disabled={disabled} />
        ) : (
          <KeyButton key={letter} label={shift ? letter.toUpperCase() : letter} onPress={() => pressLetter(letter)} disabled={disabled} />
        ))}
      </View>
      <View className="flex-row gap-[3px]">
        <KeyButton label="Shift" special weight={1.4} active={shift} onPress={() => setShift((value) => !value)} disabled={disabled} accessLabel="Shift 上档键" />
        {ROW3.map((letter) => letter === ',' || letter === '.' ? (
          <KeyButton key={letter} label={shift ? SHIFT_PUNCT[letter] : letter} onPress={() => pressPunct(letter)} disabled={disabled} />
        ) : (
          <KeyButton key={letter} label={shift ? letter.toUpperCase() : letter} onPress={() => pressLetter(letter)} disabled={disabled} />
        ))}
        <KeyButton label="Bksp" special weight={1.4} onPress={() => pressNamed('backspace')} disabled={disabled} accessLabel="Backspace 退格" />
      </View>
      <View className="flex-row gap-[3px]">
        <KeyButton label="Fn" special weight={1.1} active={fn} onPress={() => setFn((value) => !value)} disabled={disabled} />
        <KeyButton label="Ctrl" special weight={1.1} active={ctrl} onPress={() => setCtrl((value) => !value)} disabled={disabled} />
        <KeyButton label="Win" special weight={1.1} active={win} onPress={() => setWin((value) => !value)} disabled={disabled} />
        <KeyButton label="Alt" special weight={1.1} active={alt} onPress={() => setAlt((value) => !value)} disabled={disabled} />
        <KeyButton label="Space" special weight={4.1} onPress={pressSpace} disabled={disabled} />
        <KeyButton label="←" special weight={1.05} onPress={() => pressNamed('left')} disabled={disabled} accessLabel="方向键左" />
        <KeyButton label="→" special weight={1.05} onPress={() => pressNamed('right')} disabled={disabled} accessLabel="方向键右" />
        <KeyButton label="Enter" special weight={1.45} onPress={() => pressNamed('enter')} disabled={disabled} />
      </View>
    </Animated.View>
  );
}
