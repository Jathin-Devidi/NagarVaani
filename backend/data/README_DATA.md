# NagarVaani Reference Datasets

> **Important:** All boundary and risk-layer datasets in `backend/data/` are **static reference data**, not live feeds. Only **Open-Meteo weather** and the **resident's own report** are real-time.

| Dataset | Purpose | Source & License | Notes / Version |
|---|---|---|---|
| `wards.geojson` | Ward, circle, zone, and authority polygon lookup | DataMeet `Municipal_Spatial_Data` (Hyderabad GHMC wards, CC-BY-2.5) / OpenCity Hyderabad | GHMC is transitioning from 150 to 300 wards; boundary file is versioned (`BOUNDARY_VERSION`) and swappable. |
| `flood_points.geojson` | Known urban water-logging / inundation points | OpenCity Hyderabad water-logging & monsoon risk datasets (CC-BY-4.0) | Community/municipal reference points; absence of a point does not guarantee zero flood risk. |
| `jurisdictions.json` | Authority registry, department names (en/te/hi), escalation paths, verified call center (`040-2111-1111`) | Curated from public GHMC structure | Unverified emails/Twitter handles are `null` (`TODO verify`). |
