// pdfkit loads its built-in fonts with require("#standard-fonts/...") at run time. File tracing
// cannot follow that, so Vercel left the files out and every PDF failed. Requiring the two fonts
// our PDFs use, from code the tracer reads, makes it copy them.
/* eslint-disable @typescript-eslint/no-require-imports */
require("pdfkit/standard-fonts/Helvetica");
require("pdfkit/standard-fonts/HelveticaBold");
