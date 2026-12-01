import * as analyticsModel from './analytics.model';
import { findTripFacts } from './trip-facts.model';
import { groupBy, tripTotals } from './operations.service';
import { dailySeries, type ReportPeriod } from './period';
import { getSustainabilityAssumptions } from '../settings/settings.service';
import { campusDay } from '../../shared/utils/campusTime';
import { VEHICLE_TYPES } from '../../types';
import type { FuelType } from '../../types';

// Tailpipe CO2 from burning one litre. Source: US EPA, "Greenhouse Gas Equivalencies
// Calculator - Calculations and References": 8,887 g of CO2 per US gallon of petrol
// and 10,180 g per US gallon of diesel.
const LITRES_PER_US_GALLON = 3.785411784;
const CO2_KG_PER_LITRE: Record<FuelType, number> = {
    petrol: 8.887 / LITRES_PER_US_GALLON,
    diesel: 10.18 / LITRES_PER_US_GALLON,
};
const CO2_SOURCE = {
    name: 'US EPA, Greenhouse Gas Equivalencies Calculator: calculations and references',
    url: 'https://www.epa.gov/energy/greenhouse-gas-equivalencies-calculator-calculations-and-references',
};

/**
 * Measured figures come from trips, taps and GPS. Fuel and CO2 are estimates built on
 * assumptions an admin types in: while one is missing, its figure is null, never a
 * guessed default.
 */
export async function getSustainabilityReport(period: ReportPeriod) {
    const [trips, riders, units, assumptions] = await Promise.all([
        findTripFacts(period.since),
        analyticsModel.countRiders(period.since),
        analyticsModel.countRegisteredUnits(),
        getSustainabilityAssumptions(),
    ]);
    const boardings = trips.reduce((n, t) => n + t.boardings, 0);

    // 1. Fuel the fleet burned: measured distance x assumed consumption.
    const byType = groupBy(trips, (t) => t.vehicle_type);
    const fleet = VEHICLE_TYPES.flatMap((type) => {
        const group = byType.find((g) => g.key === type);
        if (!group) return [];
        const fuel = assumptions[type]?.fuel ?? null;
        const per100 = assumptions[type]?.litres_per_100km ?? null;
        const litres = per100 === null ? null : (group.distance_km * per100) / 100;
        return [
            {
                vehicle_type: type,
                trips: group.trips,
                boardings: group.boardings,
                distance_km: group.distance_km,
                fuel,
                litres_per_100km: per100,
                litres,
                co2_kg: litres === null || fuel === null ? null : litres * CO2_KG_PER_LITRE[fuel],
            },
        ];
    });

    // A total only when every vehicle type that drove has its figures.
    const complete = fleet.length > 0 && fleet.every((row) => row.co2_kg !== null);
    const fleetTotal = complete
        ? {
              litres: fleet.reduce((n, row) => n + (row.litres ?? 0), 0),
              co2_kg: fleet.reduce((n, row) => n + (row.co2_kg ?? 0), 0),
          }
        : null;

    // 2. Fuel saved by shared rides: boardings x assumed litres saved per ride.
    const perRide = assumptions.litres_saved_per_ride ?? null;
    const savedLitres = perRide === null ? null : boardings * perRide;
    const savedFuel = assumptions.saved_fuel ?? null;

    const days = new Map<string, { day: string; boardings: number; distance_km: number }>();
    for (const trip of trips) {
        const key = campusDay(trip.start_time);
        const day = days.get(key) ?? { day: key, boardings: 0, distance_km: 0 };
        day.boardings += trip.boardings;
        day.distance_km += trip.distance_km;
        days.set(key, day);
    }

    return {
        period: { days: period.days },
        measured: { ...tripTotals(trips), boardings, riders, units_registered: units },
        saved: {
            litres: savedLitres,
            co2_kg:
                savedLitres === null || savedFuel === null
                    ? null
                    : savedLitres * CO2_KG_PER_LITRE[savedFuel],
        },
        fleet,
        fleet_total: fleetTotal,
        daily: dailySeries(period, [...days.values()], (day) => ({
            day,
            boardings: 0,
            distance_km: 0,
        })),
        assumptions,
        co2_factors: { ...CO2_KG_PER_LITRE, source: CO2_SOURCE },
    };
}
