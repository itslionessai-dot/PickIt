"use client";

import { useEffect, useState } from "react";

type Banner = { id: string; title: string; body: string; background: "green" | "blue"; link_url: string | null };

export default function BannerStrip() {
  const [banners, setBanners] = useState<Banner[]>([]);
  useEffect(() => {
    let active = true;
    const load = () => fetch("/api/banners", { cache: "no-store" }).then(r => r.json()).then(d => {
      if (active) setBanners(Array.isArray(d.banners) ? d.banners : []);
    }).catch(() => { if (active) setBanners([]); });
    void load();
    const refresh = window.setInterval(load, 60000);
    return () => { active = false; window.clearInterval(refresh); };
  }, []);
  if (!banners.length) return null;
  return <div className="banner-rail" aria-label="PickIt announcements"><div className="banner-scroll">
    {[...banners, ...banners].map((banner, index) => {
      const content = <><span className="banner-title">{banner.title}</span><span className="banner-text">{banner.body}</span></>;
      return banner.link_url
        ? <a className={"promo-banner promo-" + banner.background} key={banner.id + "-" + index} href={banner.link_url} target="_blank" rel="noopener noreferrer">{content}<span className="banner-arrow">↗</span></a>
        : <div className={"promo-banner promo-" + banner.background} key={banner.id + "-" + index}>{content}</div>;
    })}
  </div></div>;
}
