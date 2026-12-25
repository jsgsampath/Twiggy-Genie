import {test,expect} from '@playwright/test';
test('home and restaurant discovery',async({page})=>{
 await page.goto('/');
 await expect(page.getByRole('heading',{name:'Craving something? Just ask Genie.'})).toBeVisible();
 await expect(page.locator('.restaurant-card').first()).toBeVisible();
 await page.waitForLoadState('networkidle');
 await page.getByRole('link',{name:'View all',exact:true}).click();
 await expect(page.getByRole('heading',{name:/Restaurants in/})).toBeVisible();
 await page.locator('.restaurant-card').first().click();
 await expect(page.getByRole('heading',{name:'Menu',exact:true})).toBeVisible();
});
test('responsive home and navigation',async({page})=>{
 await page.setViewportSize({width:390,height:844});await page.goto('/');
 await expect(page.getByRole('button',{name:'Ask Genie'})).toBeVisible();
 await page.getByRole('button',{name:'Toggle navigation'}).click();
 await page.getByRole('link',{name:'Restaurants',exact:true}).click();
 await expect(page.getByRole('heading',{name:/Restaurants in/})).toBeVisible();
 expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});
