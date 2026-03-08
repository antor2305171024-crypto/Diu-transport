-- Add password column to buses table
ALTER TABLE public.buses ADD COLUMN password TEXT;

-- Set default passwords based on bus number pattern
-- Bus-01 -> 1111, Bus-02 -> 2222, ..., Bus-10 -> 1010, Bus-20 -> 2020, Bus-100 -> 1000
UPDATE public.buses
SET password = CASE
  WHEN bus_number ~* '^bus-?0?1$' THEN '1111'
  WHEN bus_number ~* '^bus-?0?2$' THEN '2222'
  WHEN bus_number ~* '^bus-?0?3$' THEN '3333'
  WHEN bus_number ~* '^bus-?0?4$' THEN '4444'
  WHEN bus_number ~* '^bus-?0?5$' THEN '5555'
  WHEN bus_number ~* '^bus-?0?6$' THEN '6666'
  WHEN bus_number ~* '^bus-?0?7$' THEN '7777'
  WHEN bus_number ~* '^bus-?0?8$' THEN '8888'
  WHEN bus_number ~* '^bus-?0?9$' THEN '9999'
  WHEN bus_number ~* '^bus-?10$' THEN '1010'
  WHEN bus_number ~* '^bus-?20$' THEN '2020'
  WHEN bus_number ~* '^bus-?30$' THEN '3030'
  WHEN bus_number ~* '^bus-?40$' THEN '4040'
  WHEN bus_number ~* '^bus-?50$' THEN '5050'
  WHEN bus_number ~* '^bus-?60$' THEN '6060'
  WHEN bus_number ~* '^bus-?70$' THEN '7070'
  WHEN bus_number ~* '^bus-?80$' THEN '8080'
  WHEN bus_number ~* '^bus-?90$' THEN '9090'
  WHEN bus_number ~* '^bus-?100$' THEN '1000'
  ELSE LPAD(REGEXP_REPLACE(bus_number, '[^0-9]', '', 'g'), 4, REGEXP_REPLACE(bus_number, '[^0-9]', '', 'g'))
END
WHERE password IS NULL;