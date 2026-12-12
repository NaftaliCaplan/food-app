import { useIsFocused, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '../components/AppText';
import { CameraPermissionGate } from '../components/CameraPermissionGate';
import { CaptureButton } from '../components/CaptureButton';
import { PrimaryInput } from '../components/PrimaryInput';
import { ScreenHeader } from '../components/ScreenHeader';
import { Colors } from '../theme/colors';
import { Spacing } from '../theme/spacing';
import { RootStackParamList } from '../navigation/types';
import { useVolumeShutter } from '../../modules/volume-shutter/src';
import { reportError } from '../utils/reportError';

type Nav = NativeStackNavigationProp<RootStackParamList, 'FoodChecker'>;

export function FoodCheckerScreen() {
  const navigation = useNavigation<Nav>();
  const isFocused = useIsFocused();
  const [permission, requestPermission] = useCameraPermissions();
  const [foodLabel, setFoodLabel] = useState('');
  const [capturing, setCapturing] = useState(false);
  const cameraRef = useRef<CameraView>(null);

  async function handleCapture() {
    if (!cameraRef.current || !foodLabel.trim()) return;
    setCapturing(true);
    try {
      const photo = await cameraRef.current.takePictureAsync();
      if (photo) {
        navigation.navigate('Results', {
          photoUri: photo.uri,
          foodLabel: foodLabel.trim(),
        });
      }
    } catch (e) {
      reportError('Capture failed', e);
    } finally {
      setCapturing(false);
    }
  }

  const canCapture = foodLabel.trim().length > 0 && !capturing;

  useVolumeShutter(handleCapture, isFocused && !!permission?.granted && canCapture);

  return (
    <CameraPermissionGate
      permission={permission}
      requestPermission={requestPermission}
      message="CBA needs your camera to analyze food."
    >
      <View style={styles.container}>
        <SafeAreaView edges={['top']} style={styles.topBar}>
          <ScreenHeader title="Is it ready?" onBack={() => navigation.goBack()} />
          <AppText style={styles.label}>What are you checking?</AppText>
          <PrimaryInput
            value={foodLabel}
            onChangeText={setFoodLabel}
            placeholder="e.g. avocado, steak, banana..."
            maxLength={60}
            testID="food-label-input"
            accessibilityLabel="What are you checking?"
          />
        </SafeAreaView>

        <CameraView ref={cameraRef} style={styles.camera} facing="back" />

        <View style={styles.bottomBar}>
          <AppText style={styles.hint}>
            {foodLabel.trim()
              ? 'Ready — tap to capture'
              : 'Enter a food name above to enable capture'}
          </AppText>
          {capturing ? (
            <ActivityIndicator color={Colors.accent} size="large" />
          ) : (
            <CaptureButton
              onPress={handleCapture}
              disabled={!canCapture}
              accessibilityLabel="Take photo of food"
            />
          )}
        </View>
      </View>
    </CameraPermissionGate>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  topBar: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
    gap: Spacing.sm,
  },
  label: {
    color: Colors.textSecondary,
    fontSize: 13,
  },
  camera: {
    flex: 1,
    borderRadius: 0,
    overflow: 'hidden',
    marginHorizontal: Spacing.lg,
  },
  bottomBar: {
    paddingVertical: Spacing.lg,
    alignItems: 'center',
    gap: Spacing.sm,
  },
  hint: {
    color: Colors.textDisabled,
    fontSize: 13,
  },
});
