/** @type {[string, string][]} */
export const concepts = [
    [
        'Synchronized retries',
        'When clients retry at the same instant after a failed request, they can overload a server that is already recovering.',
    ],
    [
        'Exponential backoff',
        'Wait longer between network retry attempts by multiplying the delay after each failed attempt.',
    ],
    ['Demand elasticity', 'How strongly the quantity people buy changes when the price changes.'],
    ['Osmosis', 'Water moves across a selectively permeable membrane toward the side with more dissolved material.'],
    ['Counterpoint', 'Two or more independently moving musical melodies are played together.'],
    ['Supply and demand', 'Prices rise when buyers want more of a good than sellers can supply.'],
    ['Photosynthesis', 'Plants use energy from light to convert water and carbon dioxide into sugars.'],
    ['HTTP caching', 'A browser stores a response to reuse it later instead of sending another network request.'],
    ['Color contrast', 'A difference in lightness makes text stand out from a background.'],
    ['Compound interest', 'Interest accrues on both the starting amount and previously earned interest.'],
];

/** @type {[string, string | null, string?][]} */
export const cases = [
    ['Why does adding random jitter keep clients from retrying in lockstep?', 'Synchronized retries'],
    [
        'How can a service avoid another traffic spike when everyone tries a failed request again together?',
        'Synchronized retries',
    ],
    ['¿Por qué conviene que los clientes no repitan a la vez las peticiones fallidas?', 'Synchronized retries'],
    ['サーバー障害のあと、クライアントの retry が同時に集中すると何が起きますか？', 'Synchronized retries'],
    ['Why are customers less likely to stop buying some goods after a price increase?', 'Demand elasticity'],
    ['¿Qué hace que el agua atraviese una membrana hacia el lado con más sal?', 'Osmosis'],
    ['How do I sharpen a chef’s knife?', null],
    ['What caused the fall of the Western Roman Empire?', null],
    ['What are the symptoms of seasonal hay fever?', null],
    ['How do I format an IP address in a URL?', null],
    ['What does the reserve bank do with deposits?', null],
];

/** @type {[string, string][]} */
export const conversationalConcepts = [
    [
        'Synchronized retries',
        'I call it the auditorium-door pileup: clients retrying a failed request at the same instant are like a crowd all pushing through one door and causing another overload.',
    ],
    [
        'Osmosis',
        'The salt gate is my picture for a membrane that lets water through but holds dissolved salt back; there is net water movement toward the saltier side.',
    ],
];

/** @type {[string, string, string][]} */
export const conversationalQueries = [
    [
        'jitter in retry code: why adding random delay helps prevent simultaneous retries and retry storms; exponential backoff',
        'Synchronized retries',
        'Osmosis',
    ],
    [
        'plasmolysis: why a plant cell can shrivel in very salty water; osmosis, water movement, cell membrane and cell wall',
        'Osmosis',
        'Synchronized retries',
    ],
];
