/**
 * MedGuard Root Navigator
 */

import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import * as Linking from 'expo-linking';

import { RootStackParamList } from './types';
import { navigationRef, useNotificationRouting } from '../services/notificationRouting';
import { navigationIntegration, setSentryUser } from '../services/sentry';
import TabNavigator from './TabNavigator';
import WelcomeScreen from '../screens/WelcomeScreen';
import SignInScreen from '../screens/SignInScreen';
import SignUpScreen from '../screens/SignUpScreen';
import SignUp2Screen from '../screens/SignUp2Screen';
import AlertsScreen from '../screens/AlertsScreen';
import ChatbotScreen from '../screens/ChatbotScreen';
import SettingsScreen from '../screens/SettingsScreen';
import BrainReportScreen from '../screens/BrainReportScreen';
import CycleTrackerScreen from '../screens/CycleTrackerScreen';
import HealthNewsScreen from '../screens/HealthNewsScreen';
import HealthPostScreen from '../screens/HealthPostScreen';
import AccountMenuScreen from '../screens/AccountMenuScreen';
import ProfileScreen from '../screens/ProfileScreen';
import ResearchLabScreen from '../screens/ResearchLabScreen';
import MapScreen from '../screens/MapScreen';
import CommunityReportScreen from '../screens/CommunityReportScreen';
import { useAuth } from '../hooks/useAuth';
import { ResetPasswordModal } from '../components';

const Stack = createNativeStackNavigator<RootStackParamList>();

function RootNavigator() {
  const { user, isGuest, initialized, loading, pendingRecovery, updatePassword, clearRecovery } = useAuth();

  // Route notification taps to the right screen once the user is signed in.
  useNotificationRouting(Boolean(user?.id));

  // Tag Sentry events with the (non-PII) user id so issues can be grouped by user.
  React.useEffect(() => {
    setSentryUser(user?.id);
  }, [user?.id]);

  const lastRoutedRef = React.useRef<string>('');
  const hasShownWelcomeThisRunRef = React.useRef(false);
  const navReadyRef = React.useRef(false);

  React.useEffect(() => {
    if (!initialized || loading) return;
    if (!navReadyRef.current) return;

    const isAuthed = Boolean(user?.id);
    const profileComplete = Boolean((user as any)?.user_metadata?.profile_complete === true);
    const unauthTarget = hasShownWelcomeThisRunRef.current ? 'SignIn' : 'Welcome';
    const target = isAuthed ? (profileComplete ? 'MainTabs' : 'SignUp2') : isGuest ? 'MainTabs' : unauthTarget;

    const current = navigationRef.getCurrentRoute()?.name;
    if (!current) return;
    if (!isAuthed && (current === 'SignIn' || current === 'SignUp')) {
      // User is actively in the auth flow; don't bounce them back to Welcome.
      return;
    }

    const marker = `${user?.id || (isGuest ? 'guest' : 'anon')}:${target}`;
    if (lastRoutedRef.current === marker) return;
    lastRoutedRef.current = marker;

    // Avoid resetting to the route we're already on (causes double-mount flash on startup).
    if (current === target) {
      if (!isAuthed && target === 'Welcome') {
        hasShownWelcomeThisRunRef.current = true;
      }
      return;
    }

    if (!isAuthed && target === 'Welcome') {
      hasShownWelcomeThisRunRef.current = true;
    }

    try {
      navigationRef.resetRoot({ index: 0, routes: [{ name: target as any }] });
    } catch {
      // If navigation isn't ready yet, don't hard-fail.
    }
  }, [initialized, isGuest, loading, user, navigationRef]);

  // Deep linking: maps medguard://signin → SignIn screen, medguard://auth/callback → SignIn
  const linking = React.useMemo(() => ({
    prefixes: [Linking.createURL('/'), 'medguard://'],
    config: {
      screens: {
        SignIn: {
          path: 'signin',
        },
        Welcome: 'welcome',
        SignUp: 'signup',
      },
    },
    // Auth callbacks open Sign In; the AuthProvider verifies the link before
    // exposing the blocking recovery modal.
    getPathFromState: undefined,
    getStateFromPath: (path: string, options: any) => {
      // Strip hash fragments and query params for route matching
      const cleanPath = path.split('?')[0].split('#')[0];
      // Route placement is not proof that an auth callback is valid.
      if (cleanPath === 'auth/callback' || cleanPath.startsWith('auth/callback/')) {
        return {
          routes: [{ name: 'SignIn' }],
        };
      }
      // Fall back to default
      const { getStateFromPath: defaultGetState } = require('@react-navigation/native');
      return defaultGetState(path, options);
    },
  }), []);

  return (
    <NavigationContainer
      ref={navigationRef}
      linking={linking}
      onReady={() => {
        navReadyRef.current = true;
        // Give Sentry the container so it records screen-transition breadcrumbs.
        navigationIntegration.registerNavigationContainer(navigationRef);
      }}
    >
      <Stack.Navigator
        initialRouteName="Welcome"
        screenOptions={{
          headerShown: false,
          animation: 'slide_from_right',
          contentStyle: { backgroundColor: 'transparent' },
        }}
      >
        <Stack.Screen name="Welcome" component={WelcomeScreen} />
        <Stack.Screen name="SignIn" component={SignInScreen} />
        <Stack.Screen name="SignUp" component={SignUpScreen} />
        <Stack.Screen name="SignUp2" component={SignUp2Screen} />
        <Stack.Screen name="MainTabs" component={TabNavigator} />
        <Stack.Screen name="Alerts" component={AlertsScreen} />
        <Stack.Screen name="Chatbot" component={ChatbotScreen} />
        <Stack.Screen name="Settings" component={SettingsScreen} />
        <Stack.Screen name="Account" component={AccountMenuScreen} />
        <Stack.Screen name="Profile" component={ProfileScreen} />
        <Stack.Screen name="ResearchLab" component={ResearchLabScreen} />
        <Stack.Screen name="ExperimentalMap" component={MapScreen} />
        <Stack.Screen name="GeneralMap" component={MapScreen} />
        <Stack.Screen name="CommunityReport" component={CommunityReportScreen} />
        <Stack.Screen name="BrainReport" component={BrainReportScreen} />
        <Stack.Screen name="CycleTracker" component={CycleTrackerScreen} />
        <Stack.Screen name="HealthNews" component={HealthNewsScreen} />
        <Stack.Screen name="HealthPost" component={HealthPostScreen} />
      </Stack.Navigator>

      {/* Reset Password Modal — overlays any screen when recovery deep link fires */}
      <ResetPasswordModal
        visible={pendingRecovery}
        onSubmit={updatePassword}
        onDismiss={clearRecovery}
      />
    </NavigationContainer>
  );
}

export default RootNavigator;
