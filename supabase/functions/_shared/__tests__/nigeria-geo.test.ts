import { assertEquals } from 'jsr:@std/assert@1';
import { detectNigerianState } from '../nigeria-geo.ts';

Deno.test('offline Nigeria state lookup resolves cities inside their state', () => {
  assertEquals(detectNigerianState(8.4966, 4.5421), 'Kwara'); // Ilorin
  assertEquals(detectNigerianState(6.5244, 3.3792), 'Lagos'); // Lagos
  assertEquals(detectNigerianState(9.0765, 7.3986), 'Federal Capital Territory'); // Abuja
  assertEquals(detectNigerianState(5.6037, -0.187), null); // not Nigeria (Accra)
  assertEquals(detectNigerianState(51.5074, -0.1278), null); // London
});
