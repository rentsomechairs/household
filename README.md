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

## Games — Party update v3

### Install on GitHub Pages (no new Cloud Function)

1. Make a backup of your current repository. Extract the ZIP, then upload the contents of the household-main folder to the same GitHub Pages repository/folder as before. Replace the older files, including index.html; make sure play.html, tv.html, party-test.html, and the new js/css files are present.
2. In Firebase Console, select household-2c5e2, open Firestore Database > Rules, paste the entire included firestore.rules file and click Publish. The new game-room and TV rules are required for hosting, guest links and scoreboard updates. Do not replace the rules with open access to the entire database.
3. Once GitHub Pages has finished deploying, refresh Household Hub. Select your usual profile, open Games, and choose a game.
4. Create a live room and use Copy invite link. Guests open that link directly, enter their name, and join without installing the app, creating a profile, or using Google login. For players in Household Hub, open Games > Open room > Join active game using a different selected profile.

No new Firebase Functions deployment is needed. The TV projection adds a Firestore write per game action, plus reads by the display and rules. Normal Firestore quotas/billing still apply. The existing chat/push code is unchanged.

### Test without other players

Select a game, choose the settings, choose the number of simulated players and Launch test. Use the player buttons at the top of the screen to switch roles. The local simulation uses the same round rules as live rooms and does not write anything to Firestore. You can also open party-test-offline.html directly from your computer (no server or login required), or visit party-test.html after hosting. Use the Host player to advance rounds, change settings, or close the game. Choose Preview TV to see the spectator display while testing.

### Play

- Same Wavelength: 20 categories, 1,000 spectrum prompts. In-person verbal clues by default, or text clues. The two-player room starts automatically when the second player joins; larger rooms use Start game. Team format alternates between Blue and Coral (at least two players on each). Score 4/3/2/1/0 for guesses within 5/10/15/20/more points of the target.
- Tall Tales: invent a believable answer, then vote for the truth. 50 original questions, explanations, points for identifying the real answer and fooling others.
- Punchline: write a funny answer, vote on someone else's answer, then reveal authors and votes. 50 prompts.
- Odd One Out: insiders see a shared word, the outsider sees only its category. Everyone gives clues and votes; a caught outsider has a last chance to guess the word. 80 word/category combinations.

Each game supports open-ended play or a fixed-length tournament; team format is available in Same Wavelength. Game settings stay accessible during play, and players joining mid-round participate in the next round. A room expires 12 hours from creation. Multiple live rooms can run at once, and local tests do not affect them. Active rooms appear in the Games launcher. Back to Games keeps your room open; a non-host can Leave game, and a host can End game. Leaving during a round skips that round; if too few players remain, the room returns to the lobby. The game name field defaults to the selected Household Hub nickname, but changing it affects only the game and does not change your profile.

### TV scoreboard

Open or create a live game, then select Open TV. A separate browser tab receives the scoreboard, progress, prompts, round results, animated reveals and final standings. Use Fullscreen on that page. To display it on a TV, copy the TV link to a smart TV browser that supports the Firebase web app, connect a computer via HDMI, or use Chrome on a computer to cast the TV tab to a compatible Google Cast receiver on the same Wi-Fi network. Do not cast your actual player tab, since it might reveal your private clues or answers. The app does not discover TVs or control them directly. Phone players keep playing normally. An existing v2 room can acquire a TV display when a signed-in household player first opens or copies its TV link.

The TV link uses a separate random identifier. Its viewer receives a sanitized scoreboard projection, not the private player room; the secret room mapping is denied to browser reads. Display writes are coupled to game-room changes in Firestore rules, so a spectator cannot write scores using the TV capability alone. All links expire after 12 hours. Hide secrets until their reveal; open the correct TV link rather than a guest/player link.

### Guest-room privacy and limitations

Invite links are 128-bit random room capabilities. They allow access to the game room only, not additional permissions to household records. Share only with trusted players. To avoid introducing a server function, the player/role checks and secret hiding are enforced by the client, not as strong anti-cheat controls. Anyone with the invite and technical knowledge can inspect and modify the room while it is open; disabling new guests is a gameplay UI setting, not a security guarantee. Existing broad household authentication rules (including profile picker visibility) are unchanged. Expired rooms remain stored unless cleaned up by the project owner; links no longer work after expiry.

The new game index can discover active v2 rooms; older pre-v2 game data is not imported. Household calendar, tasks, lists, profiles, settings and chat data are not migrated or changed.

### Development checks

Run with Node 24: node tests/game-engine.test.mjs; node tests/game-store.test.mjs; node tests/game-ui.test.mjs; node tests/tv-view.test.mjs. The store test uses mocked Firestore transactions and the UI test exercises the controller; TV tests verify secret redaction and rendering. Live Firebase rules publishing, physical TV casting and real-browser layout must be checked after deployment.
