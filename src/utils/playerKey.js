/** Who a player on screen is. Two can share a name, so the id; the name and position only without one. */
export const playerKey = p => (p ? p.id ?? `${p.name}|${p.position}` : null);
