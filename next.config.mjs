/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // prompts/ wird zur Laufzeit vom Server gelesen
  outputFileTracingIncludes: { '/api/**': ['./prompts/**'] },
};
export default nextConfig;
