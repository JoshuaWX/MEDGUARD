import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const root = join(process.cwd(), 'mobile-expo');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

test('background location task is defined during bundle startup', () => {
  const entry = read('index.ts');
  const task = read('src/services/backgroundLocationTask.ts');
  assert.match(entry, /import ['"]\.\/src\/services\/backgroundLocationTask['"];?/);
  assert.match(task, /TaskManager\.defineTask\(BACKGROUND_LOCATION_TASK/);
  assert.doesNotMatch(task, /export function registerBackgroundLocationTask/);
});

test('all health-intelligence consumers share one provider', () => {
  const app = read('App.tsx');
  const alertsHook = read('src/hooks/useAlerts.ts');
  assert.match(app, /<IntelProvider>/);
  assert.match(alertsHook, /useIntel\(\)/);
  assert.doesNotMatch(alertsHook, /invokeEdgeFunction<.*>\('intel'/s);
});

test('My Health keeps personal wellness separate from area warnings and urgency', () => {
  const myHealth = read('src/screens/MyHealthScreen.tsx');
  const signals = read('src/components/HealthSignalsCard.tsx');
  const research = read('src/screens/ResearchLabScreen.tsx');
  const home = read('src/screens/HomeScreen.tsx');
  const alerts = read('src/screens/AlertsScreen.tsx');
  assert.doesNotMatch(myHealth, /<HealthSignalsCard|useIntel\(/);
  assert.match(myHealth, /They never affect public warnings or care urgency/);
  assert.match(signals, /PERSONAL WELLNESS · NOT URGENCY/);
  assert.doesNotMatch(signals, /activeTab === 'area'/);
  assert.match(research, /Experimental personal model/);
  assert.doesNotMatch(home, /<BrainCard/);
  assert.doesNotMatch(alerts, /<BrainCard/);
});

test('notification controls cannot expose Research Lab output as alerts', () => {
  const alerts = read('src/screens/AlertsScreen.tsx');
  assert.match(alerts, /Only published, in-scope reviewed warnings may create outbreak notifications/);
  assert.match(alerts, /Research Lab output cannot notify you/);
  assert.doesNotMatch(alerts, /useRiskMap|riskAssessment|riskAdvisories/);
});

test('Home routes through the reviewed pathway and keeps models secondary', () => {
  const home = read('src/screens/HomeScreen.tsx');
  assert.match(home, /useCholeraPathway/);
  assert.match(home, /No current reviewed warning found/);
  assert.match(home, /It does not mean disease is absent/);
  assert.doesNotMatch(home, /<DiseaseOutlookCard/);
  assert.doesNotMatch(home, /useRiskMap\(/);
  assert.doesNotMatch(home, /useIntel\(/);
});

test('Health Connect asks for Steps before opening settings', () => {
  const screen = read('src/screens/MyHealthScreen.tsx');
  const hook = read('src/hooks/useSteps.ts');
  const plugin = read('plugins/withHealthConnectPermissionDelegate.js');

  assert.match(screen, /await connectSteps\(\)/);
  assert.doesNotMatch(screen, /stepAccessState === 'health_connect_permission'[\s\S]{0,300}await openStepSettings\(\)/);
  assert.match(hook, /persistSteps\(today, 'health_connect'\)/);
  assert.match(plugin, /android\.permission\.health\.READ_STEPS/);
  assert.match(plugin, /VIEW_PERMISSION_USAGE/);
});

test('reviewed warnings, response points, and urgency share one bounded pathway interface', () => {
  const service = read('src/services/choleraPathway.ts');
  const updates = read('src/screens/UpdatesScreen.tsx');
  const care = read('src/screens/CareScreen.tsx');
  const publicPathway = readFileSync(join(process.cwd(), 'supabase/functions/public-cholera-pathway/index.ts'), 'utf8');
  assert.match(service, /public-cholera-pathway/);
  assert.match(updates, /publisher_published_at/);
  assert.match(updates, /scope_description/);
  assert.match(care, /runCholeraUrgencyCheck/);
  assert.match(care, /createCareHandoff/);
  assert.match(publicPathway, /resolveGeographicRelevance/);
  assert.doesNotMatch(publicPathway, /risk_forecast|weather|wellness|health_checkins/);
});

test('partner operations can prepare scoped warnings and capability-specific response points', () => {
  const partnerPathway = readFileSync(join(process.cwd(), 'supabase/functions/partner-pathway/index.ts'), 'utf8');
  const policy = readFileSync(join(process.cwd(), 'supabase/functions/_shared/partner-pathway-policy.ts'), 'utf8');
  const migration = readFileSync(join(process.cwd(), 'supabase/migrations/20260909104229_cholera_action_pathway.sql'), 'utf8');
  assert.match(partnerPathway, /createWarningDraft/);
  assert.match(partnerPathway, /createResponsePoint/);
  assert.match(partnerPathway, /capabilityWindowForPoint/);
  assert.match(policy, /create_warning_draft/);
  assert.match(policy, /create_response_point/);
  assert.match(migration, /assigned_organization_id/);
  assert.match(migration, /source_kind = 'partner_report' and assigned_organization_id is not null/);
});

test('the primary navigation is Home, Updates, Care, and My Health', () => {
  const tabs = read('src/navigation/TabNavigator.tsx');
  const root = read('src/navigation/RootNavigator.tsx');
  for (const name of ['Home', 'Updates', 'Care', 'MyHealth']) assert.match(tabs, new RegExp(`name="${name}"`));
  assert.doesNotMatch(tabs, /name="Map"|name="Profile"/);
  assert.match(root, /isGuest \? 'MainTabs'/);
});

test('community observations stay private and never publish themselves', () => {
  const report = read('src/screens/CommunityReportScreen.tsx');
  const publicPathway = readFileSync(join(process.cwd(), 'supabase/functions/public-cholera-pathway/index.ts'), 'utf8');
  assert.match(report, /unverified and private/);
  assert.match(publicPathway, /review_status: 'received'/);
  assert.doesNotMatch(publicPathway, /submitCommunityReport[\s\S]*pathway_reviewed_warnings/);
});

test('personal check-ins do not feed community detection without consent', () => {
  const checkin = read('src/hooks/useHealthCheckin.ts');
  const myHealth = read('src/screens/MyHealthScreen.tsx');
  assert.match(checkin, /submitCheckin\(authUser\.id, answers, null, otherSymptoms\)/);
  assert.doesNotMatch(checkin, /get_community_trends/);
  assert.doesNotMatch(myHealth, /<CommunityTrendCard/);
});

test('feature-phone channels fail closed and cannot publish model output', () => {
  const ussd = readFileSync(join(process.cwd(), 'supabase/functions/ussd/index.ts'), 'utf8');
  const sms = readFileSync(join(process.cwd(), 'supabase/functions/dispatch-sms-alerts/index.ts'), 'utf8');
  const healthPosts = readFileSync(join(process.cwd(), 'supabase/functions/dispatch-health-posts/index.ts'), 'utf8');
  assert.match(ussd, /USSD_PILOT_LIVE/);
  assert.match(ussd, /pathway_reviewed_warnings/);
  assert.doesNotMatch(ussd, /risk_forecast/);
  assert.doesNotMatch(ussd, /authorities (?:have been )?alerted/i);
  assert.match(sms, /SMS_PILOT_LIVE/);
  assert.match(sms, /pathway_reviewed_warnings/);
  assert.match(sms, /provider_not_configured/);
  assert.doesNotMatch(sms, /\.from\('risk_forecast'\)/);
  assert.doesNotMatch(sms, /status: 'simulated'/);
  assert.match(healthPosts, /SMS_PILOT_LIVE/);
  assert.match(healthPosts, /SMS provider is not configured/);
  assert.doesNotMatch(healthPosts, /status: 'simulated'/);
});

test('Research Lab output cannot trigger public push notifications', () => {
  const riskDispatch = readFileSync(join(process.cwd(), 'supabase/functions/dispatch-risk-changes/index.ts'), 'utf8');
  const areaDispatch = readFileSync(join(process.cwd(), 'supabase/functions/notify-area/index.ts'), 'utf8');
  const migration = readFileSync(join(process.cwd(), 'supabase/migrations/20260909104229_cholera_action_pathway.sql'), 'utf8');
  assert.match(riskDispatch, /research_lab_output_cannot_notify/);
  assert.doesNotMatch(riskDispatch, /\.from\('risk_forecast'\)/);
  assert.match(areaDispatch, /pathway_reviewed_warnings/);
  assert.match(areaDispatch, /\.eq\('is_training', false\)/);
  assert.doesNotMatch(areaDispatch, /\.from\('verified_reports'\)/);
  assert.match(migration, /cron\.unschedule/);
});

test('chat never silently writes symptoms or rotates free models', () => {
  const chat = readFileSync(join(process.cwd(), 'supabase/functions/chat/index.ts'), 'utf8');
  assert.doesNotMatch(chat, /FREE_MODELS/);
  assert.doesNotMatch(chat, /from\('symptom_logs'\)\.insert\(rows\)/);
  assert.match(chat, /symptomSuggestion/);
  assert.match(chat, /Nigeria's emergency number 112/);
});

test('Health News uses direct post-ingestion delivery and hardened cron timing', () => {
  const repo = process.cwd();
  const ingestion = readFileSync(join(repo, 'supabase/functions/ingest-health-news/index.ts'), 'utf8');
  const fallback = readFileSync(join(repo, 'supabase/functions/notify-area/index.ts'), 'utf8');
  const migrationName = readdirSync(join(repo, 'supabase/migrations')).find((name) => name.endsWith('_reliable_health_news_delivery.sql'));
  assert.ok(migrationName);
  const migration = readFileSync(join(repo, 'supabase/migrations', migrationName), 'utf8');
  assert.match(ingestion, /dispatchHealthNews\(admin/);
  assert.match(fallback, /dispatchHealthNews\(admin/);
  assert.match(migration, /timeout_milliseconds\s*:=\s*30000/);
  assert.match(migration, /'17 \* \* \* \*'/);
});

test('chat history is virtualized and paginated without local message caching', () => {
  const screen = read('src/screens/ChatbotScreen.tsx');
  assert.match(screen, /<FlatList/);
  assert.match(screen, /MESSAGE_PAGE_SIZE/);
  assert.match(screen, /loadEarlierMessages/);
  assert.doesNotMatch(screen, /AsyncStorage\.setItem\([^\n]*(chat_messages|messages)/);
});

test('facility cache identity includes the authenticated owner and clears by namespace', () => {
  const repository = read('src/services/facilityRepository.ts');
  const cache = read('src/services/personalHealthCache.ts');
  assert.match(repository, /`\$\{query\.userId\}\|\$\{key\(query\)\}`/);
  assert.match(repository, /clearSecureUserNamespace\('facilities'/);
  assert.match(cache, /clearSecureUserNamespace/);
});

test('release 6 native metadata and Health Connect handlers are deterministic', () => {
  const app = JSON.parse(read('app.json')) as { expo: { version: string; android: { versionCode: number }; ios: { buildNumber: string }; plugins: unknown[] } };
  const gradle = read('android/app/build.gradle');
  const manifest = read('android/app/src/main/AndroidManifest.xml');
  assert.equal(app.expo.version, '1.1.1');
  assert.equal(app.expo.android.versionCode, 6);
  assert.equal(app.expo.ios.buildNumber, '6');
  assert.doesNotMatch(JSON.stringify(app.expo.plugins), /"react-native-health-connect"/);
  assert.match(gradle, /versionCode 6/);
  assert.match(gradle, /versionName "1\.1\.1"/);
  assert.match(gradle, /signingConfig signingConfigs\.release/);
  assert.doesNotMatch(gradle, /release \{[\s\S]{0,240}signingConfig signingConfigs\.debug/);
  assert.equal((manifest.match(/androidx\.health\.ACTION_SHOW_PERMISSIONS_RATIONALE/g) ?? []).length, 1);
});

test('Sentry runtime DSN and build uploader target the same EU region', () => {
  const sentry = read('src/services/sentry.ts');
  const app = JSON.parse(read('app.json')) as { expo: { plugins: unknown[] } };
  assert.match(sentry, /ingest\.de\.sentry\.io/);
  assert.match(JSON.stringify(app.expo.plugins), /https:\/\/de\.sentry\.io\//);
});

test('signed-in Home mounts the permission primer for location and notifications', () => {
  const home = read('src/screens/HomeScreen.tsx');
  assert.match(home, /<PermissionsPrimerModal\s*\/>/);
  assert.match(home, /from '\.\.\/components'/);
});

test('Home surfaces location failures and the context bounds GPS waits', () => {
  const home = read('src/screens/HomeScreen.tsx');
  const context = read('src/hooks/LocationContext.tsx');
  assert.match(home, /locationError/);
  assert.match(context, /hasServicesEnabledAsync/);
  assert.match(context, /locationFailureMessage\('verification_failed'\)/);
  assert.match(context, /captureOperationalError\('location\.verify'/);
});

test('web skips the native version gate and auth uses a leak-free lock', () => {
  const policy = read('src/services/versionPolicy.ts');
  const supabaseService = read('src/services/supabase.ts');
  assert.match(policy, /Platform\.OS === 'web'[\s\S]{0,120}status: 'allowed'/);
  assert.doesNotMatch(supabaseService, /import \{[^}]*processLock/);
  assert.doesNotMatch(supabaseService, /lock:\s*processLock/);
  assert.match(supabaseService, /createAuthLock/);
});

test('location session effect stays stable and guest gates say sign in required', () => {
  const context = read('src/hooks/LocationContext.tsx');
  const myHealth = read('src/screens/MyHealthScreen.tsx');
  const map = read('src/screens/MapScreen.tsx');
  const profile = read('src/screens/ProfileScreen.tsx');
  assert.match(context, /refreshLocationRef\.current\(\)/);
  assert.match(context, /\[clearLocationState, sessionTrust, stopWatching, user\?\.id\]/);
  for (const screen of [myHealth, map, profile]) {
    assert.match(screen, /statusLabel="Sign in required"/);
    assert.match(screen, /showProgress=\{false\}/);
  }
});

test('health feed degrades gracefully when publication provenance column is missing', () => {
  const feed = read('src/hooks/useHealthFeed.ts');
  assert.match(feed, /isMissingProvenanceColumn/);
  assert.match(feed, /42703/);
  assert.match(feed, /BASE_POST_COLUMNS/);
});

test('granting location permission from onboarding or Settings fetches the current position', () => {
  const signUp2 = read('src/screens/SignUp2Screen.tsx');
  const settings = read('src/screens/SettingsScreen.tsx');
  assert.match(signUp2, /if \(locationGranted\)[\s\S]{0,160}refreshLocation\(\)/);
  assert.match(signUp2, /startWatching\(\)/);
  assert.match(settings, /if \(granted\)[\s\S]{0,160}refreshLocation\(\)/);
  assert.match(settings, /startWatching\(\)/);
});
