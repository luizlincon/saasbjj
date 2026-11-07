/**
 * O terminal fica aberto o dia todo e o token vale 12 h: renova com folga (aos 80 % da validade),
 * em vez de esperar um 401 no meio de um check-in.
 */
export function precisaRenovar(expiraEmSeg: number, agoraSeg: number, validadeSeg = 43200): boolean {
  return agoraSeg >= expiraEmSeg - validadeSeg * 0.2;
}
