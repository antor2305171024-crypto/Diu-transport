# Diu Transport

Build a complete production-ready web application called:



“AI Smart University Bus Tracking, Seat Availability & Arrival Prediction System”



System Goal:

Create a modern university bus tracking platform where students can see live bus locations, check seat availability, and know the predicted arrival time of each bus. The system must help students decide which bus they should board.



The system must run using only drivers' smartphones and must include a Progressive Web App (PWA) for drivers.



Platform Requirements:

Use Lovable built-in backend, database, authentication and hosting.



The application must support:



- real-time tracking

- seat availability monitoring

- arrival time prediction

- premium modern UI design



User Roles:

Admin

Driver

Student



Authentication System:



- Email and password login

- Role-based authentication

- Secure sessions

- Password reset system



Admin Dashboard Features:



Admin login

Add / edit / delete buses

Create driver accounts

Assign drivers to buses

Create bus routes

Add route stops with GPS coordinates

Set bus seat capacity

View live buses on map

View driver activity logs

Enable or disable buses

Send announcements to students



Driver Progressive Web App (PWA):



The driver interface must behave like a mobile app and be installable from the browser.



Driver Features:



Driver login

Show assigned bus name

Start Tracking button

Stop Tracking button

Request GPS permission

Send GPS coordinates every 5 seconds

Show tracking status

Show current location



Seat Availability Update:



Driver must be able to manually update bus occupancy using quick buttons.



Seat status options:



Bus Empty

Half Empty

15 Seats Available

10 Seats Available

5 Seats Available

Standing Space Available

Standing Space Almost Full

Bus Completely Full



Driver should update this instantly with one tap.



Tracking Logic:



When the driver presses Start Tracking:



1. Request GPS permission

2. Start collecting location using browser geolocation

3. Send latitude and longitude every 5 seconds

4. Send seat availability status

5. Store timestamp

6. If no update for 30 seconds mark bus as offline

7. Automatically reconnect when internet returns



Student Interface:



Students open the map to view all buses and choose the best bus to board.



Student Features:



Live bus tracking map

Animated moving bus markers

Tap bus marker to view details



Bus Details Panel must show:



Bus ID

Route Name

Seat Availability

Distance from student

Last update time

Estimated Arrival Time (ETA)



Arrival Prediction System (Very Important):



The system must calculate estimated arrival time for each bus using:



current GPS location

route distance

average bus speed

previous movement data



Example display:



Bus-03 arriving in 4 minutes

Bus-05 arriving in 7 minutes



Students must see the ETA when they tap a bus marker.



Smart Boarding Suggestion:



If multiple buses are approaching the same route, the system should visually help students choose.



Example:



Bus-01: arriving in 3 minutes but almost full

Bus-02: arriving in 5 minutes with many seats available



The interface should visually highlight the better bus option.



Map Integration:



Use OpenStreetMap for mapping.



Features:



Live moving bus markers

Route lines

Bus stops

Smooth animations

Zoom and pan interactions



Next-Level Premium UI Design (Very Important):



The interface must look like a modern premium mobile application.



UI Inspiration:



Uber mobile application

Google Maps mobile interface



Design Style:



Glassmorphism UI

Gradient backgrounds

Floating cards

Rounded components

Soft shadows

Modern typography



Student Map Experience:



Full-screen interactive map



Bus marker color indicators:



Green = many seats available

Yellow = limited seats

Red = almost full



Animated Bus Information Panel:



When a bus marker is tapped show a sliding panel containing:



Bus ID

Route

Seat availability

Distance

Estimated arrival time



Advanced UI Effects:



Smooth animated bus movement

Bus pulse animation when approaching stop

Sliding bottom panel

Animated loading indicators

Map zoom transitions

Route progress bar showing how far the bus has traveled



Driver UI Design:



Large buttons

Minimal distraction design

High contrast colors

Big seat status buttons

Dark mode support



Database Structure:



Users

Drivers

Buses

Routes

Stops

BusLocations

BusStatus

TrackingLogs

Announcements



Performance Requirements:



Real-time updates under 3 seconds

Smooth animations on mobile devices

Efficient database writes



Deployment:



Deploy using Lovable hosting

Installable PWA for drivers

Offline tolerance for temporary network loss

Error handling for GPS permission issues



Final User Experience:



Students waiting along the route open the map and instantly see:



Which bus is approaching

How full the bus is

How many minutes until arrival



This allows them to intelligently decide which bus they should board.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://diu-transport.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/c24b72a1-c700-403c-a5db-d0c3d256ceaf).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
