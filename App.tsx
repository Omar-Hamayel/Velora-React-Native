import { I18nextProvider, useTranslation } from "react-i18next";
import { i18n } from "./src/localization/core";
import LocalizedView from "./src/components/LocalizedView";
import { initializeLocalization, synchronizeLanguage } from "./src/localization/runtime";
import { getCurrentUser, getOnboardingStatus } from "./src/api/authApi";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SplashScreen from "expo-splash-screen";
import { decideStart, isFirstLaunch, markIntroSeen, rememberedStatus, rememberStatus, type OnboardingState } from "./src/startup";
import { leaveScreen, useAndroidBack } from "./src/components/unsaved";
import { missingTarget, type MissingField } from "./src/v3/plan";
import type { LabFocus } from "./src/screens/LabResultsScreen";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Animated, AppState, Dimensions, Easing, PanResponder, StyleSheet, View } from "react-native";
import OnboardingScreen, { ScreenPoint } from "./src/screens/OnboardingScreen";
import IntroScreen from "./src/screens/IntroScreen";
import WelcomeScreen from "./src/screens/WelcomeScreen";
import SignUpScreen from "./src/screens/SignUpScreen";
import HealthInfoScreen from "./src/screens/HealthInfoScreen";
import HomeScreen from "./src/screens/HomeScreen";
import ProfileScreen from "./src/screens/ProfileScreen";
import LabResultsScreen from "./src/screens/LabResultsScreen";
import BloodPressureScreen from "./src/screens/BloodPressureScreen";
import MedicationScreen from "./src/screens/MedicationScreen";
import ExerciseSafetyScreen from "./src/screens/ExerciseSafetyScreen";
import RemindersScreen from "./src/screens/RemindersScreen";
import RecommendationsV3Screen from "./src/screens/RecommendationsV3Screen";
import FoodCameraScreen from "./src/screens/FoodCameraScreen";
import HealthProfileV3Screen from "./src/screens/HealthProfileV3Screen";
import MyHealthScreen from "./src/screens/MyHealthScreen";
import type { RecommendationsTab } from "./src/screens/RecommendationsV3Screen";
import type { ProfileFocus } from "./src/screens/HealthProfileV3Screen";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { useWearableForegroundSync } from "./src/wearables/useWearableForegroundSync";
import { defineHealthSyncTask } from "./src/wearables/backgroundSync";
import { EXERCISE_SAFETY_CHECK_ENABLED, RECOMMENDATIONS_V3_ENABLED } from "./src/config/featureFlags";
import { loadPersistedSession, mapNextStepToUiStep } from "./src/api/authApi";
import { ScreenVisibleContext } from "./src/analytics/ScreenVisibility";

const BUBBLE_BASE_SIZE = 36;
// Sampled directly from assets/images/logo.png so the transition circle
// matches the logo's actual teal, not the app's generic accent color.
const BUBBLE_COLOR = "#0DB9AB";
const BUBBLE_GROW_DURATION = 650;
const BUBBLE_FADE_DURATION = 400;

const MAX_CONTENT_WIDTH = 430;
const { width: windowWidth, height: windowHeight } = Dimensions.get("window");
const contentWidth = Math.min(windowWidth, MAX_CONTENT_WIDTH);
const contentLeft = (windowWidth - contentWidth) / 2;
const contentRight = contentLeft + contentWidth;

// Distance from the bubble's origin to the farthest corner of the visible
// content area — the radius the bubble must reach to fully cover the screen.
function getRequiredRadius(origin: ScreenPoint): number {
  const corners = [
    { x: contentLeft, y: 0 },
    { x: contentRight, y: 0 },
    { x: contentLeft, y: windowHeight },
    { x: contentRight, y: windowHeight },
  ];
  return Math.max(...corners.map((c) => Math.hypot(c.x - origin.x, c.y - origin.y)));
}

type Screen =
  | "onboarding"
  | "welcome"
  | "signup"
  | "healthInfo"
  | "home"
  | "profile"
  | "labResults"
  | "bloodPressure"
  | "medication"
  | "exerciseSafety" | "reminders"
  | "recommendationsV3" | "foodCamera" | "healthProfileV3" | "myHealth";

// The flow branches from "welcome" (to either "signup" or "healthInfo"), so
// "previous screen" is a lookup rather than a simple linear order. Onboarding
// has no entry, so it has no previous screen. "home" is the app's landing
// destination once sign-up is complete, so it has no swipe-back target either.
// The three record screens are reachable from both Home and Profile, so
// their "previous" isn't a fixed lookup — it's resolved from recordsOrigin
// inside getPreviousScreen below instead of this table.
const PREVIOUS_SCREEN: Partial<Record<Screen, Screen>> = {
  signup: "welcome",
  healthInfo: "welcome",
  profile: "home",
  recommendationsV3: "home",
  foodCamera: "home",
  healthProfileV3: "home",
  myHealth: "home",
};

// REC18: the native splash stays until the first real screen is drawn, so there is no white flash and no artificial wait.
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

// REC13B-W: the background health synchronisation task must be defined when the bundle loads.
defineHealthSyncTask();

const SWIPE_DISTANCE_THRESHOLD = 80;
const SWIPE_DIRECTION_TOLERANCE = 60;

export default function App() { return <SafeAreaProvider><I18nextProvider i18n={i18n}><AppContent /></I18nextProvider></SafeAreaProvider>; }
function AppContent() {
  useTranslation();
  const [initialized, setInitialized] = useState(false);
  const [introVisible, setIntroVisible] = useState(false);

  const [screen, setScreen] = useState<Screen>("onboarding");
  useEffect(()=>{
    // Install presentation without asking permission or depending on API availability.
    void import("./src/reminders/device").then(m=>m.initializeReminderPresentation()).catch(()=>undefined);
  },[]);
  const screenRef = useRef(screen);
  screenRef.current = screen;
  // REC-09C: foreground sync of a connected health app while a signed-in screen is shown
  useWearableForegroundSync(!["onboarding", "welcome", "signup"].includes(screen));

  // REC18: decides the first screen behind the native splash (src/startup.ts). Recommendations are never waited for.
  const [recheck, setRecheck] = useState(false);
  const knownStatus = (s: OnboardingState) => rememberStatus(AsyncStorage, getCurrentUser()?.userId, s);
  useEffect(() => {
    void (async () => {
      try {
        const firstLaunch = await isFirstLaunch(AsyncStorage);       // before anything writes to the storage
        const [, signedIn] = await Promise.all([initializeLocalization().catch(() => undefined), loadPersistedSession()]);
        const start = await decideStart({ firstLaunch, signedIn, remembered: signedIn ? await rememberedStatus(AsyncStorage, getCurrentUser()?.userId) : null,
          fetchStatus: async () => { const s = await getOnboardingStatus(); void knownStatus(s); return s; } });
        void markIntroSeen(AsyncStorage);
        setOnboardingStartStep(mapNextStepToUiStep(start.nextStep));
        setScreen(start.screen); setIntroVisible(start.intro); setRecheck(start.recheck);
        if (signedIn && start.screen !== "welcome") void synchronizeLanguage().catch(() => undefined);
      } catch { setScreen("welcome"); }
      finally { setInitialized(true); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Opened from the remembered status: confirm it when the server answers, now or when the app returns to the foreground.
  useEffect(() => {
    if (!recheck) return;
    let done = false;
    const confirm = async () => {
      const user = getCurrentUser()?.userId;
      if (done) return;
      if (!user) { setRecheck(false); return; }
      try {
        const s = await getOnboardingStatus();
        if (done || getCurrentUser()?.userId !== user) return;
        void knownStatus(s); setRecheck(false);
        if (s.requiresProfileCompletion && screenRef.current === "home") { setOnboardingStartStep(mapNextStepToUiStep(s.nextStep)); setScreen("healthInfo"); }
      } catch (e) {
        if (!done && (e as { status?: number }).status === 401) { setRecheck(false); setScreen("welcome"); }
      }
    };
    void confirm();
    const sub = AppState.addEventListener("change", st => { if (st === "active") void confirm(); });
    return () => { done = true; sub.remove(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recheck]);

  // Lab Results / Blood Pressure / Medication are reachable from both Home
  // and Profile — this remembers which one to return to.
  const [recordsOrigin, setRecordsOrigin] = useState<"home" | "profile" | "healthProfileV3" | "recommendationsV3">("home");
  const recordsOriginRef = useRef(recordsOrigin);
  recordsOriginRef.current = recordsOrigin;
  // Exercise Safety Check entry (gated by EXERCISE_SAFETY_CHECK_ENABLED; disabled until approval).
  const [exerciseSafetyEntry, setExerciseSafetyEntry] = useState<"postOnboarding" | "records">("records");
  const [reminderMedicationId,setReminderMedicationId]=useState<number|undefined>();
  const [reminderOrigin,setReminderOrigin]=useState<Screen>("home");
  const [afterOnboardingReminders,setAfterOnboardingReminders]=useState(false);

  function getPreviousScreen(current: Screen): Screen | null {
    if(current==="reminders")return reminderOrigin;
    if (current === "labResults" || current === "bloodPressure" || current === "medication") {
      return recordsOriginRef.current;
    }
    if (current === "exerciseSafety") return exerciseSafetyEntry === "postOnboarding" ? "home" : recordsOriginRef.current;
    return PREVIOUS_SCREEN[current] ?? null;
  }

  const [bubbleVisible, setBubbleVisible] = useState(false);
  const bubbleVisibleRef = useRef(bubbleVisible);
  bubbleVisibleRef.current = bubbleVisible;

  const [bubbleOrigin, setBubbleOrigin] = useState<ScreenPoint>({ x: 0, y: 0 });
  const bubbleScale = useRef(new Animated.Value(1)).current;
  const bubbleOpacity = useRef(new Animated.Value(1)).current;

  // Which onboarding step to resume at, from the login response's
  // `nextStep` — lets a user who already completed some steps pick up where
  // they left off instead of restarting from Body Info.
  const [onboardingStartStep, setOnboardingStartStep] = useState<1 | 2 | 3>(1);

  const transitionTo = (target: Screen) => (origin: ScreenPoint) => {
    const targetScale = (getRequiredRadius(origin) * 2 * 1.05) / BUBBLE_BASE_SIZE;

    bubbleScale.setValue(1);
    bubbleOpacity.setValue(1);
    setBubbleOrigin(origin);
    setBubbleVisible(true);

    Animated.timing(bubbleScale, {
      toValue: targetScale,
      duration: BUBBLE_GROW_DURATION,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(() => {
      setScreen(target);
      Animated.timing(bubbleOpacity, {
        toValue: 0,
        duration: BUBBLE_FADE_DURATION,
        delay: 80,
        useNativeDriver: true,
      }).start(() => setBubbleVisible(false));
    });
  };

  // REC-12B: Recommendations can open on one category or the plan (Home tiles, quick actions, "View all").
  const [recommendationsTab, setRecommendationsTab] = useState<RecommendationsTab | null>(null);
  // REC13B (D1): the health-profile field a plan asked for, and whether the plan is rebuilt when the user comes back
  const [profileFocus, setProfileFocus] = useState<ProfileFocus | null>(null);
  // REC18: a value was just saved for the recommendations, so the screen says that they are being updated
  const [updating, setUpdating] = useState(0);
  const openRecommendations = (tab?: RecommendationsTab, saved = false) => { setRecommendationsTab(tab ?? null); setUpdating(n => (saved ? n + 1 : 0));
    transitionTo("recommendationsV3")({ x: contentLeft + 30, y: 60 }); };
  // REC18 (D2): a missing value opens the screen that holds it, and saving it returns to the tab that asked
  const [labFocus, setLabFocus] = useState<LabFocus | null>(null);
  const [bpRequested, setBpRequested] = useState(false);
  const openMissing = (m?: MissingField, tab?: RecommendationsTab | null) => {
    const origin = { x: contentLeft + 30, y: 60 }, target = m ? missingTarget(m) : "profile";
    if (m) setRecommendationsTab(tab ?? null);
    if (!m || target === "profile") { setProfileFocus(m ? { field: m.field, section: m.section } : null); transitionTo("healthProfileV3")(origin); return; }
    setRecordsOrigin("recommendationsV3");
    if (target === "bp") { setBpRequested(true); transitionTo("bloodPressure")(origin); return; }
    const kidney = m.section === "kidney_labs" || ["serum_potassium", "egfr", "uacr"].includes(m.field);
    setLabFocus({ fields: kidney ? ["serum_potassium", "egfr"] : m.field === "ldl" || /chol|hdl|trig/.test(m.field) ? ["ldl"] : ["hbA1c"], invalidDate: target === "date" });
    transitionTo("labResults")(origin);
  };
  const returnToRecommendations = () => { setLabFocus(null); setBpRequested(false); openRecommendations(recommendationsTab ?? undefined, true); };
  const handleGetStarted = transitionTo("welcome");
  const handleSignUp = transitionTo("signup");
  const handleBackToLogin = transitionTo("welcome");
  // SignUpScreen's "Next" also lands back on the login page for now, until
  // there's a real account-creation step to send it to instead.
  const handleSignUpNext = transitionTo("welcome");
  // With the Exercise Safety Check disabled (default) this is exactly the previous behaviour: go Home.
  const handleHealthInfoNext = (origin: ScreenPoint) => {
    void knownStatus({ requiresProfileCompletion: false });
    setAfterOnboardingReminders(true);setReminderOrigin("home");setReminderMedicationId(undefined);
    return transitionTo("reminders")(origin);
  };
  const handleGoToReminders=(origin:ScreenPoint,medicationId?:number)=>{
    setAfterOnboardingReminders(false);setReminderOrigin(screenRef.current);setReminderMedicationId(medicationId);transitionTo("reminders")(origin);
  };
  const handleRemindersBack=()=>{
    if(afterOnboardingReminders && EXERCISE_SAFETY_CHECK_ENABLED){setExerciseSafetyEntry("postOnboarding");transitionTo("exerciseSafety")({x:30,y:60});}
    else transitionTo(reminderOrigin)({x:30,y:60});
  };
  const handleGoToProfile = transitionTo("profile");
  const handleGoToHome = transitionTo("home");
  // Logout has no press-origin of its own to grow the bubble from — centers
  // it on the visible content area, same as the sign-up "back to login" flow.
  const handleLogout = () => {
    transitionTo("welcome")({ x: contentLeft + contentWidth / 2, y: windowHeight / 2 });
  };

  // Shared entry point for Lab Results / Blood Pressure / Medication —
  // records which screen (Home or Profile) launched it, so the back button
  // and swipe-back return to the right place.
  const goToRecordsScreen = (target: "labResults" | "bloodPressure" | "medication") => (
    origin: ScreenPoint
  ) => {
    setRecordsOrigin(screenRef.current === "profile" || screenRef.current === "healthProfileV3" ? screenRef.current : "home");
    setLabFocus(null); setBpRequested(false);
    transitionTo(target)(origin);
  };
  const handleGoToLabResults = goToRecordsScreen("labResults");
  const handleGoToBloodPressure = goToRecordsScreen("bloodPressure");
  const handleGoToMedication = goToRecordsScreen("medication");
  const handleRecordsBack = (origin: ScreenPoint) => transitionTo(recordsOriginRef.current)(origin);
  const handleGoToExerciseSafety = (origin: ScreenPoint) => {
    setRecordsOrigin(screenRef.current === "profile" ? "profile" : "home");
    setExerciseSafetyEntry("records");
    transitionTo("exerciseSafety")(origin);
  };

  // Login branches: a profile that's already complete skips straight to
  // Home, otherwise onboarding resumes at whatever step the backend says
  // the user last completed. `nextStep` is a named string ("BodyInformation",
  // "Diseases", or null) — confirmed via a real login response — mapped to
  // this app's 3-step UI by mapNextStepToUiStep.
  const handleLoginSuccess = (
    origin: ScreenPoint,
    requiresProfileCompletion: boolean,
    nextStep?: string | null
  ) => {
    void synchronizeLanguage().catch(() => undefined);
    void knownStatus({ requiresProfileCompletion, nextStep });
    if (requiresProfileCompletion) {
      setOnboardingStartStep(mapNextStepToUiStep(nextStep));
      transitionTo("healthInfo")(origin);
    } else {
      transitionTo("home")(origin);
    }
  };

  useAndroidBack(initialized && !introVisible && getPreviousScreen(screen) ? () => {
    if (bubbleVisibleRef.current) return;
    if (screenRef.current === "reminders") { handleRemindersBack(); return; }
    const previous = getPreviousScreen(screenRef.current);
    if (previous) transitionTo(previous)({ x: contentLeft + 30, y: 60 });
  } : null);

  // Swipe right anywhere (except the intro) to go back a screen —
  // an alternative to a visible back button. Ignored while a transition is
  // already animating, or on Onboarding, which has no previous screen.
  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_evt, gestureState) => {
          if (introVisible || bubbleVisibleRef.current) return false;
          if (!getPreviousScreen(screenRef.current)) return false;
          return gestureState.dx * (i18n.language === "ar" ? -1 : 1) > 24 && Math.abs(gestureState.dy) < 24;
        },
        onPanResponderRelease: (evt, gestureState) => {
          const previous = getPreviousScreen(screenRef.current);
          if (
            previous &&
            gestureState.dx * (i18n.language === "ar" ? -1 : 1) > SWIPE_DISTANCE_THRESHOLD &&
            Math.abs(gestureState.dy) < SWIPE_DIRECTION_TOLERANCE
          ) {
            const at = { x: evt.nativeEvent.pageX, y: evt.nativeEvent.pageY };
            leaveScreen(() => transitionTo(previous)(at));
          }
        },
      }),
    [introVisible]
  );

  if (!initialized) return <View style={styles.container} />;
  return (
    <LocalizedView testID="app-layout" style={styles.container} onLayout={() => SplashScreen.hide()} {...panResponder.panHandlers}>
      {/* Impressions only count once the intro and transition overlays are gone. */}
      <ScreenVisibleContext.Provider value={!introVisible && !bubbleVisible}>
      <Animated.View style={styles.layer}>
        {screen === "onboarding" && <OnboardingScreen onGetStarted={handleGetStarted} />}
        {screen === "welcome" && (
          <WelcomeScreen onSignUp={handleSignUp} onLoginSuccess={handleLoginSuccess} />
        )}
        {screen === "signup" && (
          <SignUpScreen
            onBackToLogin={() =>
              handleBackToLogin({ x: contentLeft + contentWidth / 2, y: windowHeight })
            }
            onNext={handleSignUpNext}
          />
        )}
        {screen === "healthInfo" && (
          <HealthInfoScreen initialStep={onboardingStartStep} onNext={handleHealthInfoNext} />
        )}
        {screen === "home" && (
          <HomeScreen
            onGoToProfile={handleGoToProfile}
            onGoToLabResults={handleGoToLabResults}
            onGoToBloodPressure={handleGoToBloodPressure}
            onGoToMedication={handleGoToMedication}
            onGoToReminders={handleGoToReminders}
            onGoToExerciseSafety={EXERCISE_SAFETY_CHECK_ENABLED ? handleGoToExerciseSafety : undefined}
            onGoToRecommendationsV3={RECOMMENDATIONS_V3_ENABLED ? (o => { setRecommendationsTab(null); transitionTo("recommendationsV3")(o); }) : undefined}
            onOpenRecommendations={RECOMMENDATIONS_V3_ENABLED ? openRecommendations : undefined}
            onGoToFoodCamera={RECOMMENDATIONS_V3_ENABLED ? transitionTo("foodCamera") : undefined}
            onGoToHealthProfileV3={RECOMMENDATIONS_V3_ENABLED ? transitionTo("healthProfileV3") : undefined}
            onGoToMyHealth={transitionTo("myHealth")}
            onOpenMissing={RECOMMENDATIONS_V3_ENABLED ? m => openMissing(m, null) : undefined}
          />
        )}
        {screen === "myHealth" && (
          <MyHealthScreen onBack={() => transitionTo("home")({ x: contentLeft + 30, y: 60 })}
            onOpenActivityQuestion={() => { setProfileFocus({ field: "nasem_activity_category", section: "activity" });
              transitionTo("healthProfileV3")({ x: contentLeft + 30, y: 60 }); }}
            onOpenWeight={() => { setProfileFocus({ field: "weight", section: "personal" }); transitionTo("healthProfileV3")({ x: contentLeft + 30, y: 60 }); }} />
        )}
        {screen === "recommendationsV3" && RECOMMENDATIONS_V3_ENABLED && (
          <RecommendationsV3Screen key={`${recommendationsTab ?? "all"}-${updating}`} initialTab={recommendationsTab}
            updating={updating > 0}
            onBack={() => transitionTo("home")({ x: contentLeft + 30, y: 60 })}
            onOpenProfile={openMissing} />
        )}
        {screen === "foodCamera" && RECOMMENDATIONS_V3_ENABLED && (
          <FoodCameraScreen onBack={() => transitionTo("home")({ x: contentLeft + 30, y: 60 })} />
        )}
        {screen === "healthProfileV3" && RECOMMENDATIONS_V3_ENABLED && (
          <HealthProfileV3Screen onBack={() => { setProfileFocus(null); transitionTo("home")({ x: contentLeft + 30, y: 60 }); }}
            focus={profileFocus}
            onOpenLabs={() => handleGoToLabResults({ x: contentLeft + 30, y: 200 })}
            onOpenBloodPressure={() => handleGoToBloodPressure({ x: contentLeft + 30, y: 200 })}
            onOpenMedications={() => handleGoToMedication({ x: contentLeft + 30, y: 200 })}
            onOpenReminders={() => handleGoToReminders({ x: contentLeft + 30, y: 200 })}
            onOpenConnected={() => transitionTo("myHealth")({ x: contentLeft + 30, y: 200 })}
            onOpenRecommendations={() => { const back = profileFocus ? recommendationsTab ?? "plan" : undefined; setProfileFocus(null); openRecommendations(back, true); }} />
        )}
        {screen === "profile" && (
          <ProfileScreen
            onGoToHome={handleGoToHome}
            onGoToLabResults={handleGoToLabResults}
            onGoToBloodPressure={handleGoToBloodPressure}
            onGoToMedication={handleGoToMedication}
            onGoToReminders={handleGoToReminders}
            onGoToExerciseSafety={EXERCISE_SAFETY_CHECK_ENABLED ? handleGoToExerciseSafety : undefined}
            onLogout={handleLogout}
            onGoToHealthProfile={RECOMMENDATIONS_V3_ENABLED ? transitionTo("healthProfileV3") : undefined}
            onGoToMyHealth={transitionTo("myHealth")}
            onGoToRecommendationsV3={RECOMMENDATIONS_V3_ENABLED ? () => openRecommendations() : undefined}
            onGoToFoodCamera={RECOMMENDATIONS_V3_ENABLED ? transitionTo("foodCamera") : undefined}
          />
        )}
        {screen === "labResults" && (
          <LabResultsScreen focus={labFocus} onSaved={labFocus ? returnToRecommendations : undefined}
            onBack={() =>
              handleRecordsBack({ x: contentLeft + 30, y: 60 })
            }
          />
        )}
        {screen === "bloodPressure" && (
          <BloodPressureScreen startNew={bpRequested} onSaved={bpRequested ? returnToRecommendations : undefined}
            onBack={() =>
              handleRecordsBack({ x: contentLeft + 30, y: 60 })
            }
          />
        )}
        {screen === "medication" && (
          <MedicationScreen
            onConfigureReminder={id=>handleGoToReminders({x:30,y:60},id)}
            onBack={() =>
              handleRecordsBack({ x: contentLeft + 30, y: 60 })
            }
          />
        )}
        {screen === "exerciseSafety" && EXERCISE_SAFETY_CHECK_ENABLED && (
          <ExerciseSafetyScreen
            entry={exerciseSafetyEntry}
            onBack={() =>
              exerciseSafetyEntry === "postOnboarding"
                ? transitionTo("home")({ x: contentLeft + 30, y: 60 })
                : handleRecordsBack({ x: contentLeft + 30, y: 60 })
            }
          />
        )}
        {screen === "reminders" && <RemindersScreen medicationId={reminderMedicationId} onBack={handleRemindersBack}/>}
      </Animated.View>
      </ScreenVisibleContext.Provider>

      {introVisible && <IntroScreen onDone={() => setIntroVisible(false)} />}

      {bubbleVisible && (
        <Animated.View
          testID="navigation-transition"
          pointerEvents="none"
          style={[
            styles.bubble,
            {
              left: bubbleOrigin.x - BUBBLE_BASE_SIZE / 2,
              top: bubbleOrigin.y - BUBBLE_BASE_SIZE / 2,
              opacity: bubbleOpacity,
              transform: [{ scale: bubbleScale }],
            },
          ]}
        />
      )}
    </LocalizedView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  layer: {
    ...StyleSheet.absoluteFill,
  },
  bubble: {
    position: "absolute",
    width: BUBBLE_BASE_SIZE,
    height: BUBBLE_BASE_SIZE,
    borderRadius: BUBBLE_BASE_SIZE / 2,
    backgroundColor: BUBBLE_COLOR,
  },
});
