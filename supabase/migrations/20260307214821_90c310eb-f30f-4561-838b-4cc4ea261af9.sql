
-- Delete duplicate/near-identical stops from R4
-- Stop 7 (ae3883bb) is ~80m from পল্লবী থানা - duplicate
-- পল্লবী থানা stop 8 (9338c650) is identical to stop 6 - duplicate  
-- Stop 14 (70fd8524) is ~60m from Birulia Bridge - duplicate
DELETE FROM public.route_stops WHERE id IN (
  'ae3883bb-02dc-48ee-b85c-f509ae12a5d0',
  '9338c650-12a7-4fe4-b8cd-a23122238f46',
  '70fd8524-35cc-46d4-abed-158964527f50'
);

-- Now re-order all remaining R4 stops in proper geographical sequence (ECB → DSC)
UPDATE public.route_stops SET stop_order = 1 WHERE id = 'a210d00b-e63b-4ba9-8bd7-111e3e0336af'; -- ECB Chattor
UPDATE public.route_stops SET stop_order = 2 WHERE id = '0495eb25-d4b8-4a52-9264-70165ee983d2'; -- Kalshi Mor
UPDATE public.route_stops SET stop_order = 3 WHERE id = '00537de0-67a7-4f7b-bdd9-ee769a8c3e59'; -- Mirpur 12
UPDATE public.route_stops SET stop_order = 4 WHERE id = '0aa52760-5b06-4220-b610-aa7aedf9e91c'; -- তুরাগ থানা
UPDATE public.route_stops SET stop_order = 5 WHERE id = 'f2583690-d5c4-483a-a75e-e75b7e990a99'; -- Mirpur 12 (South)
UPDATE public.route_stops SET stop_order = 6 WHERE id = 'e8fbc436-7fb2-43ad-b8ab-0893f7462e46'; -- পল্লবী থানা - Mirpur 11
UPDATE public.route_stops SET stop_order = 7 WHERE id = 'e0af5db1-9d4a-470b-b945-e353fce859e0'; -- Mirpur 02
UPDATE public.route_stops SET stop_order = 8 WHERE id = '7c4ee980-d1e0-4d0e-91cd-f0c573887dff'; -- Ghat Par - Mirpur 01
UPDATE public.route_stops SET stop_order = 9 WHERE id = 'da76b691-0a36-45a2-858d-7352c3b07182'; -- Beribadh
UPDATE public.route_stops SET stop_order = 10 WHERE id = '93e2f3e5-6eae-4c62-ac86-be4752fad932'; -- Birulia Bridge Bus Stand
UPDATE public.route_stops SET stop_order = 11 WHERE id = 'c30a19db-9e76-4855-9094-cbacb93a7752'; -- Akran Bazar
UPDATE public.route_stops SET stop_order = 12 WHERE id = '7147dd72-f3c5-42da-9aa7-257511dcd2ba'; -- Khagan
UPDATE public.route_stops SET stop_order = 13 WHERE id = 'e30a83c2-dedb-4605-adb3-41499cdb48e4'; -- Daffodil Smart City

-- Clear route_geometry so it regenerates from OSRM
UPDATE public.routes SET route_geometry = NULL WHERE id = 'a0000001-0000-0000-0000-000000000004';

-- Rename duplicate "Mirpur 12" at stop 5 to avoid confusion
UPDATE public.route_stops SET name = 'Mirpur 12 (Pallabi Side)' WHERE id = 'f2583690-d5c4-483a-a75e-e75b7e990a99';
