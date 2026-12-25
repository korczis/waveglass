// On a phone the receiver's parts stand in another order than in the page's text, so on a slow line a
// part that comes later would push down one already read. They are laid out as they come and shown
// here, once the last of them is in the page.
document.getElementById('main-content').classList.remove('max-lg:invisible');
