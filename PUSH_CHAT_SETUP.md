# Household Hub — PWA, Chat & Push setup

The app code is complete. Chat works after the included Firestore rules are deployed. Push requires one Firebase console value and deployment of the included Cloud Function.

## 1. Generate the Web Push key
Firebase Console → Project settings → Cloud Messaging → Web Push certificates → Generate key pair.
Copy the PUBLIC key into `js/firebase-config.js` as `WEB_PUSH_VAPID_KEY`.

## 2. Deploy rules + push function + hosting
From this folder, with Firebase CLI authenticated and this Firebase project selected:

    firebase deploy --only firestore:rules,functions,hosting

If you host the site somewhere else, deploy the rules and function here and upload the web files to your normal HTTPS host. Web push requires HTTPS (localhost is allowed for development).

## 3. Enable notifications on each device/profile
Open Household Hub → Settings → Enable notifications. Each phone/browser needs to opt in once for each signed-in profile that should receive messages.

On iPhone/iPad, install Household Hub to the Home Screen before enabling notifications. Safari → Share → Add to Home Screen, open the installed app, then enable notifications.

## What was added
- Installable PWA manifest and icons
- Service worker / Firebase Cloud Messaging receiver
- Per-profile push-device registration
- Household Chat tab with live Firestore conversations
- New chat messages trigger a Cloud Function that pushes the sender name + message preview to the recipient's registered devices
- Tapping a notification opens Household Hub Chat
- Firestore rules for private participant-only message reads and owner-only push-device writes

Never place a Firebase service-account private key or FCM server credential in browser code. The included Cloud Function uses Firebase Admin credentials on the server.
