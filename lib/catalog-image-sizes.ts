/** Match the public grid breakpoints; conservative viewport widths include gutters. */
export function catalogImageSizes(columns:2|3|4=2){
 const tablet=columns===2?'50vw':columns===3?'33.34vw':'25vw';
 return '(max-width: 359px) 50vw, (max-width: 620px) 33.34vw, (max-width: 1199px) '+tablet+', (max-width: 1366px) and (pointer: coarse) '+tablet+', (min-width: 1440px) 16.67vw, 20vw';
}
