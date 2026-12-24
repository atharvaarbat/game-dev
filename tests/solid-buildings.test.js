import { CATALOG } from '../src/maps/catalog.js';
import { solid } from './helpers/solid.js';

solid((type) => CATALOG[type].group === 'Buildings');
