# Mi Fitness (Xiaomi) in My Health

Checked on 26 December 2026. VeLora has no Xiaomi connection of its own. Mi Fitness shares its records with the phone's
health platform, and the existing reader, consent, checks, upload and refresh handle them like those of any other app.

    Xiaomi or Redmi band/watch -> Mi Fitness -> Health Connect (Android) or Apple Health (iPhone) -> VeLora

## What the official pages say

| Point | Finding | Source |
|---|---|---|
| Health Connect | "Synchronize your fitness and health data to Google Health Connect" (optional permission; listing updated 24 December 2026) | [Google Play, com.xiaomi.wearable](https://play.google.com/store/apps/details?id=com.xiaomi.wearable&hl=en) |
| Connection | Cloud sync on, then Profile > Third-party data > Health Connect > Connect | [Smart Band 11 Active FAQ](https://www.mi.com/global/support/faq/details/KA-728033/) |
| Workouts on Android | Workout records synchronise after the account is authorised | [REDMI Watch 6 Active FAQ](https://www.mi.com/global/support/faq/details/KA-728115/) |
| Older pages | The Smart Band 9 Active page names Google Fit and Strava only | [KA-517372](https://www.mi.com/global/support/faq/details/KA-517372/) |
| iPhone | Profile > Third-party data > Health, then choose the data | [KA-243012](https://www.mi.com/global/support/faq/details/KA-243012/) |
| Scales | S200 and S400 weighings do not reach Mi Fitness | [S200 FAQ](https://www.mi.com/global/support/faq/details/KA-515895/), [S400 FAQ (French)](https://www.mi.com/fr/support/faq/details/KA-115722/) |
| Blood pressure | Not measured by Xiaomi wearables or Mi Fitness; typed in by hand | [KA-108945](https://www.mi.com/global/support/article/KA-108945/) |
| Health Connect | Android 9 or later; part of the system from Android 14 | [Android Developers](https://developer.android.com/health-and-fitness/health-connect/availability) |

The mi.com pages were read as search extracts (the site refuses automated reading); the Google Play page was read directly.

Not published by Xiaomi, so not claimed: a list of measurements for Health Connect, a list of supported regions, the first
Mi Fitness version with Health Connect, and how the mainland China app behaves. The Watch H1 blood pressure model is a
mainland China product and was not examined.

## Status shown in the app

A record that really arrived always shows as received; the rest follows the documents (`src/wearables/miFitness.ts`).

| Status | Android | iPhone |
|---|---|---|
| Supported (named by Xiaomi) | exercise sessions | sleep, heart rate, blood oxygen |
| Not verified | steps, distance, active calories, sleep, heart rate, resting heart rate, blood oxygen, weight | steps, distance, active calories, exercise sessions, resting heart rate, weight |
| Not available | blood pressure, glucose | blood pressure, glucose |

## Source names

`com.xiaomi.wearable` (Google Play) and `com.xiaomi.miwatch.pro` (App Store) are shown as Mi Fitness,
`com.xiaomi.hm.health` and `HM.wristband` as Zepp Life, `com.xiaomi.mihome` as Xiaomi Home. Health Connect's own step
counter is "this phone", also under the name `android` that it used before June 2026. Exact names only.

## Counted once

Steps, distance, calories and active minutes: an interval that overlaps one already counted is skipped. Sleep: the union
of the asleep intervals. Weight and resting heart rate: equal readings within 10 minutes are kept once, different ones are
left out. Exercise sessions: the Backend branch `feature/mi-fitness-health-connect` keeps one record when two apps
recorded the same session under different kinds; the server that is running now does not have this last step.

## Known limits

- No real Xiaomi device was used. What a band writes (types, sleep stages, interval lengths) must be seen on a phone.
- A step record that ends exactly at midnight belongs to two days and is left out, as for every source. If Mi Fitness wrote
  one record per whole day, its steps would be missing, never doubled.
- Two apps that disagree about being awake at night give the longer sleep, as before.
