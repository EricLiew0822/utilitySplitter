# House Utility Splitter

A utility-bill calculator for shared homes. Split electricity, room air-conditioner usage, and water bills fairly between tenants.

[Open the live app](https://utilitycalculator.netlify.app/)

## What it does

- Calculates the electricity rate after applying the previous month's balance.
- Tracks each room's air-conditioner sub-meter and splits its cost only among that room's tenants.
- Splits unmetered common-area electricity and water costs across every tenant.
- Supports rounded-up, rounded, exact, and manual electricity rates.
- Saves the current bill and statement history in the browser with `localStorage`.
- Creates a copyable payment summary and a printable A4 statement.
- Starts next month with one tap: readings and any balance move forward.
- Works on phones: the calculator becomes three short steps (Bill, Rooms, Split) with a share bar at the bottom.

## How the calculation works

1. The unit rate is calculated from `(electric bill - previous balance) / total grid kWh`.
2. Each room's AC usage is `current meter - previous meter`.
3. Remaining grid usage is treated as common-area electricity and divided among all tenants.
4. Water is divided equally among all tenants.
5. Each tenant pays their common electricity, room AC share, and water share.

## Unusual cases

The browser app also handles cases an equal split gets wrong:

- **Partial-month stays:** set a tenant's days stayed (under **Adjust**) and the days in the billing cycle. Their common, water, and room AC shares scale with the days they stayed.
- **Replaced or reset meters:** tick *Meter replaced or reset this cycle* on a room and enter the old meter's final reading and the new meter's readings.
- **Vacant rooms:** leave a room's tenant names empty and choose whether its AC cost is shared by everyone or billed to the landlord.
- **Extra charges or credits:** add an amount and reason under **Adjust**. Everyone's share of shared usage goes down (or up) by the same amount, so the house still collects the full bill.
- **Water exemptions:** tick *Exempt from water* under **Adjust**.
- **Shortfalls:** if the house collects less than the bills, the shortfall is shown and *Start next month* adds it to the next electric bill.

A warnings panel flags readings that look wrong, such as room sub-meters above the main meter, a meter going backwards, duplicate names, or a shortfall. The Python engine still does the original equal split only.

## Project structure

```
public/                        Browser application, styles, and printable invoice
public/engine.js               Split engine used by the browser app and invoice
src_python/calculator.py       Shared calculation engine and interactive CLI
src_python/test_calculator.py  Unit test for the calculation rules
netlify/functions/calculate.py Netlify API handler using the Python engine
netlify.toml                   Netlify publish, function, and API routing settings
```

## Run locally

Preview the browser app:

```bash
python3 -m http.server 8000 --directory public
```

Then open <http://localhost:8000>.

Run the command-line calculator:

```bash
python3 src_python/main.py
```

Run the tests:

```bash
cd src_python
python3 test_calculator.py
```

## Deploy

The project is configured for Netlify: it publishes `public/` and serves Python functions from `netlify/functions/`.
