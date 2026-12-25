# Decisions

## Asked for by the owner

- Trips with one or several destinations, and instructions per destination
- Share one trip temporarily, to view or to edit
- When the trip ends, everything stays saved for the owner and the shared links stop working
- Google Maps links work in the app
- Design first, then build in phases
- The code is in a public GitHub repository, `chandramohanV/travel-planner`

## Taken as agreed

These were proposed, and the owner said to go ahead without objecting. Say so if one is wrong.

| Decision | Why |
|---|---|
| A web app that can be installed from the browser | One version for phone and laptop, no store fees |
| A standard web stack, not Mendix | Working offline and low hosting cost matter most here. What Mendix offers for either was not checked. |
| One owner. Others join only through a shared link. | Smallest first version |
| Trips are stored online and sync between devices | Sharing needs it, and a lost phone does not lose the trips |
| Shared links close at midnight on the last day | Matches "once the trip is completed" |
| Guests need no sign-in | Easiest for guests. A forwarded link works for anyone until it closes. |

## Decided while building

The owner asked for all phases to be built without stopping, with questions at the end. These choices were made to allow that. Say so if one is wrong.

| Decision | Why |
|---|---|
| React, TypeScript and Vite. Cloudflare Workers for the server and Cloudflare D1 for the database. | The suggestion made in phase 0 |
| The owner signs in with one long passcode, kept as a Cloudflare secret | A code by email needs a mail domain, which is not set up. Changing the passcode signs out every device. |
| The app is called "Travel planner" | Until there is a name |
| Each phase is one pull request, merged and put live before the next one starts | Asked for by the owner |
| Places are looked up at Photon (OpenStreetMap) and Open-Meteo, which also gives the time zone | Open-Meteo knows towns only, not holiday parks or hotels. Both are free and without a key. The owner's or guest's own browser asks them, not the server, because Photon refuses requests from Cloudflare. So these services see the visitor's IP address and the typed text, as the map tile server already sees the address. Only the typed text and the coordinates found are sent: no cookie, guest token or referrer. The app credits OpenStreetMap under the matches. |
| A guest who can edit cannot change the trip's name or start date, or delete stops or transport. They delete only instructions added through their own link. | The spec says guests add and change; removing the owner's things was not asked for |
| A guest's address becomes `/g/<key>`, made from a hash of the token | The token leaves the address bar and a reload still works |
| Offline, a guest stops seeing the saved copy once the closing time has passed on the device. It is deleted only when the server says the link is closed. | A wrong clock must not destroy the copy |
| A link is shown once, right after it is made | Only its hash is stored |
| A link allows 120 changes in 10 minutes, and a stop holds 200 instructions | A forwarded link cannot fill the database |
| On computers, the booking email text and the emergency number have a microphone too. A dictated email is not cut to length, and words that are not a number are not put in the number field. | The owner wants to speak instead of type. A silent cut would lose part of an email, and a wrong emergency number is worse than none. |

The microphone uses the browser's own speech recognition. The browser's maker (Google for Chrome) may process the audio on its servers; this app never receives or stores audio.
| The map uses OpenStreetMap, not a Google map | No key, no billing account and no cost. "Open in Google Maps" is one tap away. |
| Photos and files are kept in private Cloudflare R2 storage: 10 MB a file, 10 files an instruction, 5 GB in all, 100 MB for each guest link | Stays inside the free 10 GB |
| A picture on an instruction is shown small beside it, not as its file name, and opens full screen (design "A. Beside the item") | Chosen by the owner: a camera's file name says nothing |
| Pictures are always shown whole, in a landscape box of the same size on every row; nothing is cropped | Asked for by the owner: a square cut off the ends of a wide photo |
| The browser makes a small copy of each picture when it is uploaded; older pictures and those it cannot read have none and are loaded themselves | A list must not download 10 MB photos, and the Worker does not resize pictures on the free plan |
| Reminders are web push notifications, for the owner only | No extra service. On an iPhone the app has to be on the home screen. |
| Phase 5 is import from a pasted booking email, not AI suggestions | It saves typing on every booking. The email is read by an AI model at Cloudflare, after card and passport numbers are removed, and is not kept. |
| At most 20 imports a day | Even 20 of the longest emails stay inside Cloudflare's free daily allowance, so the running cost is nil |

### Why Cloudflare

Checked on 24 December 2026.

- Workers free plan: 100,000 requests a day. Requests for the app's own static files are free and unlimited. ([limits](https://developers.cloudflare.com/workers/platform/limits/), [pricing](https://developers.cloudflare.com/workers/platform/pricing/))
- D1 free plan: 5 million rows read and 100,000 rows written a day, 5 GB of storage. Over the daily limit, queries fail until midnight UTC. ([pricing](https://developers.cloudflare.com/d1/platform/pricing/))

One person's trips should stay far below this.
