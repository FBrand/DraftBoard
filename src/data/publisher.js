/** Where the show's picks would be published. No host yet: the relay plugs in here. */
let publisher = null;

export function setPublisher(next) { publisher = next; }

export function publishPick(pick) {
    // A failing publisher must not stop the pick halfway.
    try {
        publisher?.publish(pick);
    } catch (err) {
        console.warn('Publishing a pick failed', err);
    }
}
