import AsyncStorage from '@react-native-async-storage/async-storage';
import { getApp, getApps, initializeApp } from 'firebase/app';
import * as FirebaseAuth from 'firebase/auth';
import {
  getAuth,
  initializeAuth,
  type Auth,
  type Persistence,
} from 'firebase/auth';
import {
  getFirestore,
  initializeFirestore,
  type Firestore,
} from 'firebase/firestore';
import firebaseConfig from '../../../../firebase-applet-config.json';

export const LEMON_CLOUD_URL = 'https://lemon-140348737718.asia-south1.run.app';
export const MOBILE_AUTH_BRIDGE_URL = `${LEMON_CLOUD_URL}/?mobile_auth=1`;
export const MOBILE_AUTH_REDIRECT_URI = 'lemon://auth';
export const FIREBASE_DATABASE_ID = firebaseConfig.firestoreDatabaseId;

const isNewApp = getApps().length === 0;
export const app = isNewApp ? initializeApp(firebaseConfig) : getApp();

function initMobileAuth(): Auth {
  try {
    const getRNPersistence = (
      FirebaseAuth as unknown as {
        getReactNativePersistence?: (storage: typeof AsyncStorage) => Persistence;
      }
    ).getReactNativePersistence;
    if (getRNPersistence) {
      return initializeAuth(app, {
        persistence: getRNPersistence(AsyncStorage),
      });
    }
  } catch {
    // Already initialized (e.g. fast refresh)
  }
  return getAuth(app);
}

function initMobileFirestore(): Firestore {
  try {
    return initializeFirestore(
      app,
      { experimentalForceLongPolling: true },
      firebaseConfig.firestoreDatabaseId,
    );
  } catch {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
}

export const auth = initMobileAuth();
export const db = initMobileFirestore();
