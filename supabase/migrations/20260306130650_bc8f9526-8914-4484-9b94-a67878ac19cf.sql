
-- Fix R1 (Dhanmondi ↔ DSC) route stop coordinates to match actual road path via Dhaka-Aricha Highway (N5)
-- Stops 1-3 (Dhanmondi, Shyamoli, Technical Mor) are already correct on Mirpur Road
-- Fixing stops 4-11 to be on the correct Dhaka-Aricha Highway / Savar / Ashulia corridor

-- Stop 4: Majar Road Gabtoli (fix longitude - move west to actual Gabtoli bus terminal area)
UPDATE route_stops SET latitude = 23.7900, longitude = 90.3440 
WHERE id = '754f01a1-4215-4692-80de-c32fa3c8cba2';

-- Stop 5: Konabari Bus Stop (fix - was way too east, move to N5 highway Konabari junction)
UPDATE route_stops SET latitude = 23.8320, longitude = 90.2820 
WHERE id = 'dab9f1ae-985c-4171-a29a-b152a20dd683';

-- Stop 6: Eastern Housing (fix - move west to actual Eastern Housing near Savar)
UPDATE route_stops SET latitude = 23.8500, longitude = 90.2700 
WHERE id = 'f6c94955-bed1-40d2-8331-bf8f9ab623e1';

-- Stop 7: Rupnagar (fix - move west to Rupnagar residential area near Savar)
UPDATE route_stops SET latitude = 23.8580, longitude = 90.2630 
WHERE id = 'ccd7cb4a-ee89-4bd5-9a2c-a23ed3e4d7eb';

-- Stop 8: Birulia Bus Stand (fix - move west to Birulia on Ashulia road)
UPDATE route_stops SET latitude = 23.8710, longitude = 90.2570 
WHERE id = '5779a404-c681-49cf-b3c7-4e44729b14ec';

-- Stop 9: Akran Bazar (fix - move west to Akran Bazar near Ashulia)
UPDATE route_stops SET latitude = 23.8790, longitude = 90.2480 
WHERE id = '3e61bbc7-aad9-4b3f-b8f7-ec743c8a6a2f';

-- Stop 10: Khagan (fix - move west to Khagan Bazar near DSC)
UPDATE route_stops SET latitude = 23.8840, longitude = 90.2380 
WHERE id = '63637442-eae3-440f-b7fa-17ca2c59de8e';
