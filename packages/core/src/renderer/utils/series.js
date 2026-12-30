// 合集 allEpisodes 已展开嵌套分 P。切换期间它可能仍指向旧视频。
export function readSeries(ugc, player) {
  if (!ugc?.cid || player?.isOgv || player?.isPlayLocal || player?.isInteraction) return;
  const view = ugc.videoData?.View;
  if (view?.bvid && ugc.bvid && view.bvid !== ugc.bvid) return;
  const season = view?.ugc_season;
  const video = ugc.bvid || view?.bvid;
  const candidates = [ugc.allEpisodes, ugc.pages || view?.pages];
  if (ugc.sectionList?.length && !ugc.allEpisodes?.length) {
    candidates.unshift(ugc.sectionList.flatMap(section => (section.episodes || []).flatMap(item =>
      item.pages?.length > 1 ? item.pages.map(page => ({ ...item, ...page })) : item)));
  }
  for (const list of candidates) {
    if (!Array.isArray(list) || list.length < 2) continue;
    const collection = list !== ugc.pages && list !== view?.pages;
    const index = list.findIndex(item => item?.cid && String(item.cid) === String(ugc.cid));
    if (index < 0 || (collection && video && list[index].bvid && list[index].bvid !== video)) continue;
    const id = collection ? "s:" + (season?.id || player?.sectionsId || list[0].bvid || list[0].cid)
      : "v:" + (video || ugc.aid || list[0].cid);
    function go(i) {
      const target = list[i];
      if (!target || i === index) return;
      const bvid = target.bvid || video;
      const page = target.page?.page || target.page || (collection ? 1 : i + 1);
      if (bvid && typeof ugc.ugcReload === "function") {
        return ugc.ugcReload({ bvid, page });
      }
      // 旧版按严格相等查 cid，alt 开启后越界会跳推荐。
      if (Math.abs(i - index) === 1 && typeof ugc.ugcChange === "function") {
        return ugc.ugcChange({ cid: list[index].cid, offset: i - index, alt: false, auto: false, listLoop: false });
      }
    }
    return { id, list, index, go };
  }
}
