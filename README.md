# Household Hub

A touch-friendly household dashboard designed for GitHub Pages, Amazon Echo Show/Silk, phones, tablets, and desktop browsers.

## Run locally on Windows

Do not open `index.html` through a `file:///` address. Extract the ZIP and double-click:

```text
Start_Household_Hub.bat
```

The launcher starts a local Python HTTP server and opens Chrome Incognito at `http://127.0.0.1:8000/`. If Chrome is unavailable, it tries Microsoft Edge InPrivate. Keep the command window open while using the app and press Ctrl+C to stop it.

## Firebase configuration

This build is configured for:

```text
Firebase project: household-2c5e2
Household path: households/primary-home
```

Google Authentication must be enabled. Add these under **Authentication → Settings → Authorized domains**:

- `localhost`
- your GitHub Pages hostname, such as `your-account.github.io`

Publish the included `firestore.rules` under **Firestore Database → Rules**.

## Firebase is the source of truth

Calendar events, household profiles, tasks, task completions, lists, list items, and settings are stored in Firestore. Opening the site in an Incognito/InPrivate window and signing in loads the same information from Firebase.

The browser still stores Firebase's authentication persistence for the active browser session. That is normal and only controls whether Google keeps the user signed in. Household content is not stored in localStorage.

Closing every Incognito window normally clears the Incognito authentication session, so Google may ask you to sign in again next time. After signing in, all household content returns from Firestore.

## Optimized Firestore structure

The app no longer rewrites one large household document for every change. It uses separate documents:

```text
households/primary-home
households/primary-home/configuration/settings
households/primary-home/members/{uid}
households/primary-home/events/{eventId}
households/primary-home/tasks/{taskId}
households/primary-home/lists/{listId}
households/primary-home/completions/{taskId__date}
```

Examples:

- Completing a task writes or deletes only one completion document.
- Adding an event writes only that event document.
- Deleting a task deletes only that task document.
- Editing a list writes only that list document.
- Saving household settings updates only the settings document.

An older single-document Household Hub database is migrated automatically the first time this version loads successfully.

## Loading indicators

A blocking loading indicator appears for initial Firebase loading, manual refreshes, profile changes, and writes that should not be interrupted. Task checkmarks update immediately and sync in the background, reverting if Firebase rejects the write.

## Security note

The included starter rules require Google authentication, but any authenticated Google account that can reach the app can currently access `primary-home`. Before sharing the URL publicly, restrict access to your household members' Firebase UIDs or implement invitation-based membership rules.

## Echo Show / Silk Google sign-in

The app detects Amazon Silk and uses Firebase `signInWithRedirect()` rather than a popup. Desktop browsers continue to use popup sign-in, with an automatic redirect fallback if a popup is blocked. After Google returns to the app, Firebase restores the authentication session and the pending profile nickname is saved to Firestore.

## Phone / QR sign-in requirement

In Firebase Console, open **Authentication → Sign-in method** and enable both:

- Google
- Anonymous

Anonymous Authentication is used only to let a new device load the household profile list and wait for a phone approval. Household profiles and app data remain stored in Firestore.

Publish the included `firestore.rules` after uploading this version because it adds the `authRequests` subcollection used by QR sign-in.


## Profile switching

The arrow beside the active profile picture returns to the profile chooser without signing out of Google. Profiles are only removed through Delete profiles.

## PWA, Chat, and Push Notifications (2026-09-19)

This build includes an installable PWA, household chat, and Firebase Cloud Messaging push notifications.

### Firebase deployment required
The browser UI works after hosting the updated files, but automatic push alerts for chat require the included Cloud Function and updated Firestore rules to be deployed to the `household-2c5e2` Firebase project.

From this folder, with Firebase CLI signed in to the correct project:

    npm --prefix functions install
    firebase use household-2c5e2
    firebase deploy --only firestore:rules,functions,hosting

If this project is hosted somewhere other than Firebase Hosting, deploy the web files there as usual and run:

    firebase deploy --only firestore:rules,functions

The supplied Cloud Messaging key is stored as the public Web Push VAPID key in `js/firebase-config.js`. It is expected to be public in a web client. Server-side sending is performed only by the Cloud Function using Firebase Admin credentials; no private server key is embedded in the browser.

### iPhone/iPad
Add Household Hub to the Home Screen first. Open the installed Home Screen app, then tap **Enable push notifications** in Settings or Chat.

## Games — Same Wavelength
Deploy the new callable function and rules from this folder:

    npm --prefix functions install
    firebase deploy --project household-2c5e2 --only firestore:rules

Publish the updated web files using your existing hosting workflow (or `firebase deploy --project household-2c5e2 --only hosting` if using Firebase Hosting). Cloud Functions requires Blaze billing. Existing chat function is not replaced by this targeted deploy. Each player needs a distinct signed-in Google household profile. One active game, 2–12 players; second player starts play, later arrivals participate next round. Host can edit settings; category changes apply next round and mode changes after a guess has been locked must wait until reveal. All guesses are private until reveal; the callable function stores the target in a server-only document. No game push notifications are included. The 1,000 prompts are combinations of subject and opposing descriptors (50 per category). Existing household access rules are retained; review them before public deployment.

## Firestore-only game update
Publish firestore.rules in Firebase Console and upload website files to GitHub. No game function deployment required. Game state and targets are readable by signed-in household members; the UI hides targets until reveal. Existing chat push function is unchanged and still needs its own deployment if desired.
