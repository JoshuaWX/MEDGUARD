/**
 * My Health state built on the single personal-health dashboard request.
 * Personal check-ins stay owner-scoped. They are not loaded into community
 * detection or area-warning context without a future explicit consent model.
 */
import { useState, useCallback } from 'react';
import { useAuth } from './useAuth';
import { usePersonalHealthData } from './PersonalHealthDataContext';
import {
  CheckinAnswers,
  HealthCheckin,
  HealthStreak,
  CommunityTrend,
  RiskLevel,
  submitCheckin,
  calculateRiskLevel,
  getRiskLevelDisplay,
  getStreakEmoji,
  getStreakMessage,
} from '../services/healthCheckin';
import type { PersonalHealthProfileSummary } from '../services/personalHealthDashboard';
import type { ScorePoint } from '../services/healthScore';
import type { StepPoint } from '../services/activity';
import { toUserMessage } from '../services/errorMessages';

interface UseHealthCheckinReturn {
  loading: boolean;
  submitting: boolean;
  error: string | null;
  hasCheckedIn: boolean;
  todayCheckin: HealthCheckin | null;
  streak: HealthStreak;
  streakEmoji: string;
  streakMessage: string;
  communityTrends: CommunityTrend[];
  trendMessage: string | null;
  recentCheckins: HealthCheckin[];
  profile: PersonalHealthProfileSummary | null;
  scoreTrend: ScorePoint[];
  activityTrend: StepPoint[];
  personalDataLastUpdated: string | null;
  usingCachedPersonalData: boolean;
  submitDailyCheckin: (answers: CheckinAnswers, otherSymptoms?: string) => Promise<void>;
  calculateRisk: (answers: CheckinAnswers) => RiskLevel;
  getRiskDisplay: (level: RiskLevel) => ReturnType<typeof getRiskLevelDisplay>;
  refresh: () => Promise<void>;
}

const emptyStreak: HealthStreak = {
  currentStreak: 0,
  longestStreak: 0,
  lastCheckinDate: null,
};

export function useHealthCheckin(): UseHealthCheckinReturn {
  const { user: authUser, session } = useAuth();
  const {
    dashboard,
    loading,
    error: dashboardError,
    cacheFreshness,
    lastUpdated,
    refresh: refreshDashboard,
  } = usePersonalHealthData();
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const streak = dashboard?.streak ?? emptyStreak;
  const todayCheckin = dashboard?.todayCheckin ?? null;

  const refresh = useCallback(async () => {
    await refreshDashboard();
  }, [refreshDashboard]);

  const submitDailyCheckin = useCallback(async (
    answers: CheckinAnswers,
    otherSymptoms?: string,
  ) => {
    if (!authUser?.id || !session?.access_token || session.user.id !== authUser.id) {
      throw new Error('You must be signed in to submit a check-in');
    }
    if (todayCheckin) {
      throw new Error('You have already completed your check-in for today');
    }

    setSubmitting(true);
    setSubmitError(null);
    try {
      // State is deliberately omitted: a personal check-in is not consent to
      // contribute to community detection or area-level symptom aggregation.
      await submitCheckin(authUser.id, answers, null, otherSymptoms);
      // The insert is confirmed before this refresh. Only the confirmed RPC
      // response is saved back into the encrypted device cache.
      await refreshDashboard();
    } catch (cause) {
      const message = toUserMessage(cause, 'checkin');
      setSubmitError(message);
      throw cause;
    } finally {
      setSubmitting(false);
    }
  }, [authUser?.id, refreshDashboard, session?.access_token, session?.user.id, todayCheckin]);

  const error = submitError ?? (dashboardError ? toUserMessage(dashboardError, 'checkin') : null);

  return {
    loading,
    submitting,
    error,
    hasCheckedIn: Boolean(todayCheckin),
    todayCheckin,
    streak,
    streakEmoji: getStreakEmoji(streak.currentStreak),
    streakMessage: getStreakMessage(streak.currentStreak),
    communityTrends: [],
    trendMessage: null,
    recentCheckins: dashboard?.recentCheckins ?? [],
    profile: dashboard?.profile ?? null,
    scoreTrend: dashboard?.scoreTrend ?? [],
    activityTrend: dashboard?.activityTrend ?? [],
    personalDataLastUpdated: lastUpdated,
    // Only call out the offline/stale-cache case. A fresh cached payload is
    // normal on launch and is silently replaced by the background refresh.
    usingCachedPersonalData: cacheFreshness === 'stale',
    submitDailyCheckin,
    calculateRisk: calculateRiskLevel,
    getRiskDisplay: getRiskLevelDisplay,
    refresh,
  };
}

export type { CheckinAnswers, HealthCheckin, HealthStreak, CommunityTrend, RiskLevel };
export { calculateRiskLevel, getRiskLevelDisplay, getStreakEmoji, getStreakMessage };
