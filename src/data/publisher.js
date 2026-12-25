/** Where the show's picks would be published. No host yet: the relay plugs in here. */
let publisher = null;

export function setPublisher(next) { publisher = next; }

export function publishPick(pick) { publisher?.publish(pick); }
