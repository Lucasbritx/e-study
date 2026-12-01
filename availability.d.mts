import type {Availability} from './src/types';
export const WEEKDAYS:readonly string[];
export function defaultAvailability():Availability;
export function validateAvailability(value:unknown):Availability;
