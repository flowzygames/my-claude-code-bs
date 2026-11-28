// Every random world event, gathered for the director (events.js). Scripts are split by theme.
import { CRIME } from './events_crime.js';
import { CITY } from './events_city.js';
import { PEOPLE } from './events_people.js';

export const DEFS = [...CRIME, ...CITY, ...PEOPLE];
