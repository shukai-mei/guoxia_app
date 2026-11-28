const BASE_URL = 'https://www.qingtinkanfang.com/'

Page({
  data: {
    webviewSrc: BASE_URL
  },

  onLoad(options) {
    wx.login({
      success: (res) => {
        if (res.code) {
          const extra = options && options.query ? `&${options.query}` : ''
          this.setData({ webviewSrc: `${BASE_URL}?wxcode=${res.code}${extra}` })
        }
      }
    })
  }
})
