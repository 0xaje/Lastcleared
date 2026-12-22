// The Frame only bundles the Forge bridge, shared formatting and local assets.
const fs=require('node:fs');
fs.mkdirSync('resource/review',{recursive:true});
for(const f of ['index.html','review.css']) fs.copyFileSync('review/'+f,'resource/review/'+f);
require('esbuild').buildSync({entryPoints:['review/app.ts'],outfile:'resource/review/app.js',bundle:true,minify:true,platform:'browser',target:'es2020'});
