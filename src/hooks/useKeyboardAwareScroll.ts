import { useCallback, useEffect, useRef, useState } from "react";
import {
  Keyboard,
  type HostInstance,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  TextInput,
  type ViewInstance,
  useWindowDimensions,
  type ViewStyle,
} from "react-native";

/** Breathing room kept between the focused field and the sheet edges. */
export const FIELD_MARGIN = 16;

/** Share of the window the sheet may cover. */
const SHEET_MAX_RATIO = 0.88;

/** A sheet never shrinks below this, so a tall keyboard cannot collapse it. */
const MIN_SHEET_HEIGHT = 240;

/** Time for the window resize / keyboard inset to land before measuring. */
const SETTLE_MS = 50;

/** Rounding slack when comparing the window height with the keyboard top. */
const WINDOW_RESIZE_SLACK = 8;

/**
 * How far the sheet has to move up for the keyboard.
 *
 * The sheet's bottom edge is placed exactly on the keyboard's top edge. That
 * edge is read from the keyboard event (`keyboardTop`), never from a height
 * plus an assumed inset: Android reports the keyboard without its own toolbar
 * row, so adding the navigation-bar inset lifted the sheet past the keyboard
 * and left a visible strip of the screen underneath.
 *
 * An `ADJUST_RESIZE` window (React Native's Android modals) already ends at the
 * keyboard, so the sheet only needs lifting while the window is still full
 * height - which is what edge-to-edge Android and iOS report. The height is
 * only used as a fallback before the root has been measured.
 */
export function getKeyboardLift({
  keyboardHeight,
  keyboardTop,
  rootHeight,
  windowHeight = 0,
  bottomInset = 0,
}: {
  keyboardHeight: number;
  keyboardTop: number;
  rootHeight: number;
  windowHeight?: number;
  bottomInset?: number;
}): number {
  if (keyboardHeight <= 0) return 0;

  // Distance from the window's bottom edge to the top of the keyboard.
  const keyboardDepth = keyboardHeight + bottomInset;
  if (rootHeight <= 0) return keyboardDepth;

  // The measured top edge is authoritative: it already includes the keyboard's
  // own toolbar row, so the sheet lands exactly on the keyboard.
  if (rootHeight > keyboardTop + WINDOW_RESIZE_SLACK) {
    return Math.round(rootHeight - keyboardTop);
  }

  // The keyboard starts outside the root, so the window resized for it. Only a
  // window that still reports its full height needs the height-based estimate.
  const keyboardStartsInsideWindow =
    windowHeight > 0 && windowHeight > keyboardTop + WINDOW_RESIZE_SLACK;
  if (!keyboardStartsInsideWindow) return 0;

  const covered = rootHeight - (windowHeight - keyboardDepth);
  if (covered <= WINDOW_RESIZE_SLACK) return 0;
  return Math.round(covered);
}

/**
 * Distance the sheet scrolls so the focused field clears the viewport
 * (negative when the field sits above it). All values are window coordinates.
 */
export function getRevealOffset({
  fieldY,
  fieldHeight,
  viewportY,
  viewportHeight,
  margin = FIELD_MARGIN,
}: {
  fieldY: number;
  fieldHeight: number;
  viewportY: number;
  viewportHeight: number;
  margin?: number;
}): number {
  const top = viewportY + margin;
  const bottom = viewportY + viewportHeight - margin;

  if (fieldY + fieldHeight > bottom) return fieldY + fieldHeight - bottom;
  if (fieldY < top) return fieldY - top;
  return 0;
}

/**
 * Keyboard handling for a bottom sheet that owns a scrolling body.
 *
 * The sheet is lifted by the keyboard (or left alone when the window resizes
 * itself), and the field that had focus is scrolled above the keyboard once it
 * has opened. Nothing is animated by the hook, and no layout work happens on
 * focus, so the input keeps focus while the keyboard animates in.
 */
export function useKeyboardAwareSheet({
  bottomInset = 0,
}: { bottomInset?: number } = {}) {
  const { height: windowHeight } = useWindowDimensions();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const viewportRef = useRef<ViewInstance>(null);
  const offsetRef = useRef(0);
  const rootHeightRef = useRef(0);
  const bottomInsetRef = useRef(bottomInset);
  const windowHeightRef = useRef(windowHeight);
  const focusedFieldRef = useRef<HostInstance | null>(null);
  const keyboardRef = useRef<{ height: number; screenY: number } | null>(null);
  const [lift, setLift] = useState(0);
  const [rootHeight, setRootHeight] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const liftFor = useCallback((keyboard: { height: number; screenY: number }) =>
    getKeyboardLift({
      keyboardHeight: keyboard.height,
      keyboardTop: keyboard.screenY,
      rootHeight: rootHeightRef.current,
      windowHeight: windowHeightRef.current,
      bottomInset: bottomInsetRef.current,
    }), []);

  useEffect(() => {
    bottomInsetRef.current = bottomInset;
    windowHeightRef.current = windowHeight;
    // The inset can arrive after the first layout (insets are measured async).
    const keyboard = keyboardRef.current;
    if (keyboard) setLift(liftFor(keyboard));
  }, [bottomInset, windowHeight, liftFor]);

  const onRootLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const next = event.nativeEvent.layout.height;
      rootHeightRef.current = next;
      setRootHeight((current) =>
        Math.abs(current - next) < 1 ? current : next,
      );

      // A window that resizes for the keyboard may report its new height after
      // the keyboard event; recompute so the sheet is lifted exactly once.
      const keyboard = keyboardRef.current;
      if (!keyboard) return;
      const nextLift = liftFor(keyboard);
      setLift((current) =>
        Math.abs(current - nextLift) < 1 ? current : nextLift,
      );
    },
    [liftFor],
  );

  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      offsetRef.current = event.nativeEvent.contentOffset.y;
    },
    [],
  );

  const scrollToField = useCallback((field: HostInstance | null) => {
    if (!field) return;

    field.measureInWindow((_x, fieldY, _width, fieldHeight) => {
      viewportRef.current?.measureInWindow(
        (_viewportX, viewportY, _viewportWidth, viewportHeight) => {
          const offset = getRevealOffset({
            fieldY,
            fieldHeight,
            viewportY,
            viewportHeight,
          });

          if (offset === 0) return;
          scrollRef.current?.scrollTo({
            y: Math.max(0, offsetRef.current + offset),
            animated: true,
          });
        },
      );
    });
  }, []);

  /** Remembers the field. Scrolling waits for the keyboard when it is closed. */
  const reveal = useCallback(
    (field: HostInstance | null) => {
      if (!field) return;
      focusedFieldRef.current = field;
      // With the keyboard already up the layout is final, so move right away.
      if (Keyboard.isVisible()) scrollToField(field);
    },
    [scrollToField],
  );

  /**
   * Reveals whichever input currently has focus, so a form does not need to
   * thread a ref through every field it renders.
   */
  const revealFocusedInput = useCallback(() => {
    reveal(TextInput.State.currentlyFocusedInput() ?? null);
  }, [reveal]);

  // With the keyboard open the sheet fills the space above it, so the form gets
  // as tall as it can instead of floating with a gap under it. A small reserve
  // keeps the rounded top edge clear of the status bar.
  const availableWithKeyboard = Math.max(
    MIN_SHEET_HEIGHT,
    rootHeight - lift - 16,
  );

  const sheetStyle: ViewStyle = {
    marginBottom: lift,
    maxHeight:
      rootHeight > 0
        ? keyboardVisible
          ? availableWithKeyboard
          : Math.max(MIN_SHEET_HEIGHT, rootHeight * SHEET_MAX_RATIO)
        : keyboardVisible
          ? "100%"
          : `${SHEET_MAX_RATIO * 100}%`,
  };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | null = null;
    let frame: number | null = null;

    const clearPending = () => {
      if (timer) clearTimeout(timer);
      if (frame !== null) cancelAnimationFrame(frame);
      timer = null;
      frame = null;
    };

    const show = Keyboard.addListener("keyboardDidShow", (event) => {
      const { height, screenY } = event.endCoordinates;
      keyboardRef.current = { height, screenY };
      setKeyboardVisible(height > 0);

      // Sheets that never call `reveal` still follow the input that opened the
      // keyboard.
      if (!focusedFieldRef.current) {
        focusedFieldRef.current =
          TextInput.State.currentlyFocusedInput() ?? null;
      }

      // Wait for the window resize (if any) to land before deciding whether the
      // sheet has to move, then scroll once that lift has been laid out.
      clearPending();
      timer = setTimeout(() => {
        setLift(liftFor({ height, screenY }));
        frame = requestAnimationFrame(() => {
          frame = requestAnimationFrame(() => {
            frame = null;
            scrollToField(focusedFieldRef.current);
          });
        });
      }, SETTLE_MS);
    });

    const hide = Keyboard.addListener("keyboardDidHide", () => {
      clearPending();
      keyboardRef.current = null;
      setLift(0);
      setKeyboardVisible(false);
    });

    return () => {
      show.remove();
      hide.remove();
      clearPending();
    };
  }, [liftFor, scrollToField]);

  return {
    scrollRef,
    viewportRef,
    onScroll,
    reveal,
    revealFocusedInput,
    sheetStyle,
    onRootLayout,
    keyboardVisible,
  };
}
