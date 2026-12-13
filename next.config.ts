import { NextConfig } from "next";

const nextConfig: NextConfig = {
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'images.pexels.com',
      },
      {
        protocol: 'https',
        hostname: 'legolab-karlsruhe.de',
      },
    ],
    unoptimized: true,
  },

  // Nur lokal: /uploads an das Produktiv-Strapi weiterleiten.
  // Auf dev/www übernimmt das der Server (siehe Issue), dort ist das nicht nötig.
  //vor commit entfernen
  /*async rewrites() {
    if (process.env.NODE_ENV !== "development") return [];
    return [
      {
        source: "/uploads/:path*",
        destination: "https://www.legolab-karlsruhe.de/uploads/:path*",
      },
    ];
  },*/

};

export default nextConfig;