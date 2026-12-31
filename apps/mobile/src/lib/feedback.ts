import {
  LayoutAnimation,
  Platform,
  Share,
  UIManager,
  Vibration,
} from 'react-native';

let layoutEnabled = false;

export function enableLayoutAnimations(): void {
  if (layoutEnabled) return;
  layoutEnabled = true;
  if (
    Platform.OS === 'android' &&
    typeof UIManager.setLayoutAnimationEnabledExperimental === 'function'
  ) {
    UIManager.setLayoutAnimationEnabledExperimental(true);
  }
}

export function animateLayout(): void {
  enableLayoutAnimations();
  LayoutAnimation.configureNext({
    duration: 210,
    create: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
    update: {
      type: LayoutAnimation.Types.easeInEaseOut,
    },
    delete: {
      type: LayoutAnimation.Types.easeInEaseOut,
      property: LayoutAnimation.Properties.opacity,
    },
  });
}

export function hapticLight(): void {
  try {
    if (Platform.OS === 'android') {
      Vibration.vibrate(8);
    }
  } catch {
    // Ignore devices without vibrator permission/hardware
  }
}

export function hapticMedium(): void {
  try {
    if (Platform.OS === 'android') {
      Vibration.vibrate(16);
    }
  } catch {
    // Ignore devices without vibrator
  }
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const RN = require('react-native') as {
      Clipboard?: { setString?: (val: string) => void };
    };
    if (RN.Clipboard && typeof RN.Clipboard.setString === 'function') {
      RN.Clipboard.setString(text);
      return true;
    }
  } catch {
    // Fallback below
  }
  try {
    await Share.share({ message: text });
    return true;
  } catch {
    return false;
  }
}
