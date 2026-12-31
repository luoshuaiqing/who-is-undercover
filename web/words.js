const pairs = [
  [['火锅', '围着一口热汤，一边煮食材一边吃的料理。'], ['冒菜', '把食材烫熟后连汤盛在碗里的四川小吃。']],
  [['月亮', '围绕地球转动的一颗天然卫星。'], ['星星', '夜空中看起来像一个个光点的天体。']],
  [['豆浆', '黄豆磨浆后煮熟的饮品。'], ['牛奶', '奶牛产出的乳汁。']],
  [['雨衣', '下雨时穿在身上用来防水的衣物。'], ['雨伞', '撑开以后挡在头顶防雨的工具。']],
];

let previous;
export function draw() {
  const options = pairs.filter(pair => pair !== previous);
  previous = options[Math.floor(Math.random() * options.length)];
  return previous;
}
