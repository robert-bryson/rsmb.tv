"""Reconstruct earlier visitor inventories without changing the published files."""
from visitor_area_parking import restore_baseline
from visitor_catalog_review import CatalogReview
from visitor_expansion import Expansion
from visitor_facilities import AUDIT, CACHE, DATA, PLACES, read
from visitor_followup import FollowUp
from visitor_precision import Precision
from visitor_site_review import SiteReview
from visitor_winter_parking import baseline, prior_places


def before_area_parking(area, originals):
    """Undo parking revisions before removing new lots and their approach pins."""
    data = prior_places(area, read(PLACES / (area + '.json')), originals)
    restore_baseline(data)
    return data


class PositionReviews:
    """Use the same review order to restore pilot pins and replay corrections."""

    def __init__(self, catalog, aerial, cache):
        self.catalog = catalog
        self.expansion = Expansion(catalog.primary.copy(), aerial, cache)
        self.followup = FollowUp(self.expansion)
        self.precision = Precision(self.followup)
        sites = SiteReview(self.precision)
        access = SiteReview(self.precision, sites)
        self.site_reviews = (sites, access, SiteReview(self.precision, access))
        self.originals = baseline()

    def pilot(self, area):
        data = before_area_parking(area, self.originals)
        self.catalog.restore(area, data)
        for review in reversed((self.precision, *self.site_reviews)):
            review.restore_pilot(area, data)
        return data

    def apply(self, area, data, decisions, maps, assets, network):
        self.expansion.apply(area, data, decisions)
        self.followup.apply(area, data, maps, assets, network)
        self.precision.apply(area, data, network, maps, assets)
        for review in self.site_reviews:
            review.apply(area, data, network)

    def reports(self):
        for review in (self.expansion, self.followup, self.precision, *self.site_reviews):
            yield from review.reports()


def pilot_inventory(sheets):
    catalog = CatalogReview(read(DATA / 'resort-lodges.json')['lodges'])
    reviews = PositionReviews(catalog, read(AUDIT / 'aerial-review/review.json'), CACHE)
    return {area: reviews.pilot(area) for area in {m['area'] for m in sheets.values()}}
