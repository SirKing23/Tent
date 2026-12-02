import {
  createContext,
  type ReactNode,
  useContext,
} from "react";
import { Modal, Platform, Pressable, ScrollView, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useKeyboardAwareSheet } from "../src/hooks/useKeyboardAwareScroll";

/** Reveals the focused input inside the sheet; a no-op outside a sheet. */
const SheetRevealContext = createContext<() => void>(() => {});

/** Call from a field's `onFocus` to keep it above the keyboard. */
export const useSheetReveal = (): (() => void) =>
  useContext(SheetRevealContext);

/** Slide-up sheet used for dashboard notifications and account settings. */
export function BottomSheet({
  visible,
  onClose,
  children,
}: {
  visible: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  // Lifts the sheet above the keyboard and scrolls the focused field into view.
  const {
    scrollRef,
    viewportRef,
    onScroll,
    revealFocusedInput,
    sheetStyle,
    onRootLayout,
    keyboardVisible,
  } = useKeyboardAwareSheet({
    // Android reports the keyboard without the navigation bar.
    bottomInset: Platform.OS === "android" ? insets.bottom : 0,
  });

  return (
    <Modal
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      {/*
        No `KeyboardAvoidingView`: inside a modal it re-pads the layout while
        Android also resizes the window, which left the sheet short and under
        the keyboard. The root measures the available space instead and the
        sheet is lifted by the measured keyboard height.
      */}
      <View className="flex-1 justify-end" onLayout={onRootLayout}>
        <Pressable
          accessibilityLabel="Close sheet"
          accessibilityRole="button"
          className="absolute inset-0 bg-slate-900/40"
          onPress={onClose}
        />
        <View
          className="rounded-t-3xl bg-white px-5 pt-3"
          style={[
            {
              // The keyboard already covers the safe area, so its inset would
              // only leave a dead strip above it.
              paddingBottom: keyboardVisible
                ? 8
                : Math.max(insets.bottom, 16) + 16,
            },
            sheetStyle,
          ]}
        >
          <View className="mb-4 h-1.5 w-12 self-center rounded-full bg-slate-200" />
          <View ref={viewportRef} style={{ flexShrink: 1 }}>
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={{ paddingBottom: 4 }}
              keyboardShouldPersistTaps="handled"
              onScroll={onScroll}
              scrollEventThrottle={16}
              showsVerticalScrollIndicator={false}
              style={{ flexShrink: 1 }}
            >
              <SheetRevealContext.Provider value={revealFocusedInput}>
                {children}
              </SheetRevealContext.Provider>
            </ScrollView>
          </View>
        </View>
      </View>
    </Modal>
  );
}
