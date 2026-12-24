// The sample wardrobe, and the words the app uses for clothes.
// wear: women, men or both, used only to choose which samples to show.
// warm: 1 light, 2 medium, 3 warm.  dressy: 1 relaxed, 2 smart, 3 festive.
const TYPES = { top: 'Tops', bottom: 'Bottoms', dress: 'Dresses', outer: 'Coats and jackets', shoes: 'Shoes', bag: 'Bags', extra: 'Accessories' };
const TYPE_ONE = { top: 'Top', bottom: 'Bottom', dress: 'Dress', outer: 'Coat or jacket', shoes: 'Shoes', bag: 'Bag', extra: 'Accessory' };

const COLOURS = {
  white: '#f5f3ef', black: '#1d1b1c', grey: '#7d7f84', beige: '#cda878', brown: '#5a3a28', blue: '#6d93bf', navy: '#23344f',
  red: '#b4122d', pink: '#e5a0a4', orange: '#cf6a35', yellow: '#dba91f', green: '#3f7a55', purple: '#7c5aa6', gold: '#c9a24d'
};
const NEUTRAL = ['white', 'black', 'grey', 'beige', 'brown', 'blue', 'navy', 'gold'];

// the last column says what each piece is for: C class, W work, K café, L walk, B birthday, D date
const FOR = { C: 'Class', W: 'Work', K: 'Café', L: 'Walk', B: 'Birthday', D: 'Date' };
const SAMPLE = [
  ['sweater', 'Burgundy sweater', 'top', 'red', 3, 1, 'both', 'C K'],
  ['shirt', 'White shirt', 'top', 'white', 2, 2, 'both', 'W B D'],
  ['tee', 'White T-shirt', 'top', 'white', 1, 1, 'both', 'C L'],
  ['tank', 'Green knit top', 'top', 'green', 1, 2, 'women', 'K'],
  ['yellow', 'Yellow T-shirt', 'top', 'yellow', 1, 1, 'women', 'C L'],
  ['stripes', 'Striped jumper', 'top', 'navy', 2, 1, 'men', 'C K'],
  ['hoodie', 'White hoodie', 'top', 'white', 2, 1, 'both', 'C L'],
  ['jeans', 'Wide-leg jeans', 'bottom', 'blue', 2, 1, 'both', 'C K L'],
  ['trousers', 'Black trousers', 'bottom', 'black', 2, 2, 'both', 'W B D'],
  ['skirt', 'Cherry polka-dot skirt', 'bottom', 'red', 2, 2, 'women', 'K D'],
  ['satin', 'Green satin skirt', 'bottom', 'green', 2, 3, 'women', 'B'],
  ['palm', 'Palm print trousers', 'bottom', 'red', 1, 1, 'women', 'K'],
  ['dress', 'Black slip dress', 'dress', 'black', 1, 3, 'women', 'D'],
  ['coat', 'Camel coat', 'outer', 'beige', 3, 2, 'both', 'W K D'],
  ['blazer', 'Grey blazer', 'outer', 'grey', 2, 2, 'both', 'W'],
  ['denim', 'Denim jacket', 'outer', 'navy', 2, 1, 'both', 'C K'],
  ['boots', 'Black lace-up boots', 'shoes', 'black', 3, 1, 'both', 'C K'],
  ['sneakers', 'White sneakers', 'shoes', 'white', 2, 1, 'both', 'C L'],
  ['derby', 'Brown leather shoes', 'shoes', 'brown', 2, 2, 'men', 'W K'],
  ['brogues', 'Black brogues', 'shoes', 'black', 2, 3, 'men', 'W B'],
  ['slingback', 'Black slingbacks', 'shoes', 'black', 1, 2, 'women', 'W'],
  ['heels', 'Red block heels', 'shoes', 'red', 1, 3, 'women', 'D'],
  ['sandals', 'Gold sandals', 'shoes', 'gold', 1, 3, 'women', 'B'],
  ['backpack', 'Black backpack', 'bag', 'black', 1, 1, 'both', 'C L'],
  ['hobo', 'Brown shoulder bag', 'bag', 'brown', 1, 1, 'women', 'K'],
  ['satchel', 'Tan satchel', 'bag', 'orange', 1, 2, 'both', 'K W'],
  ['tote', 'Pink handbag', 'bag', 'pink', 1, 2, 'women', 'D'],
  ['scarf', 'Mustard scarf', 'extra', 'yellow', 3, 1, 'both', 'C K'],
  ['hoops', 'Gold hoops', 'extra', 'gold', 1, 2, 'women', 'K D'],
  ['sweatshirt', 'Grey sweatshirt', 'top', 'grey', 2, 1, 'both', 'C L'],
  ['oxford', 'Light blue shirt', 'top', 'blue', 2, 2, 'both', 'C W'],
  ['turtleneck', 'Black turtleneck', 'top', 'black', 3, 2, 'both', 'W K D'],
  ['cardigan', 'Cream cable cardigan', 'top', 'beige', 3, 1, 'women', 'C K'],
  ['cami', 'Burgundy satin top', 'top', 'red', 1, 3, 'women', 'D'],
  ['silkshirt', 'Black satin shirt', 'top', 'black', 2, 3, 'both', 'B D'],
  ['sequin', 'Silver sequin top', 'top', 'grey', 1, 3, 'women', 'B'],
  ['polo', 'Beige knit polo', 'top', 'beige', 2, 1, 'men', 'K'],
  ['chinos', 'Beige chinos', 'bottom', 'beige', 2, 2, 'both', 'W K'],
  ['joggers', 'Charcoal joggers', 'bottom', 'grey', 2, 1, 'both', 'L'],
  ['miniskirt', 'Black leather mini skirt', 'bottom', 'black', 2, 3, 'women', 'B D'],
  ['pleated', 'Grey tailored trousers', 'bottom', 'grey', 2, 2, 'both', 'W B'],
  ['indigo', 'Dark straight jeans', 'bottom', 'navy', 2, 1, 'both', 'C K D'],
  ['leggings', 'Black leggings', 'bottom', 'black', 2, 1, 'women', 'L'],
  ['satindress', 'Burgundy satin dress', 'dress', 'red', 1, 3, 'women', 'B D'],
  ['knitdress', 'Cream knit dress', 'dress', 'beige', 3, 2, 'women', 'K W'],
  ['biker', 'Black leather jacket', 'outer', 'black', 2, 2, 'both', 'K D'],
  ['puffer', 'Navy puffer jacket', 'outer', 'navy', 3, 1, 'both', 'C L'],
  ['varsity', 'Burgundy varsity jacket', 'outer', 'red', 2, 1, 'both', 'C'],
  ['fleece', 'Green fleece jacket', 'outer', 'green', 2, 1, 'both', 'L'],
  ['velvet', 'Black velvet blazer', 'outer', 'black', 2, 3, 'both', 'B'],
  ['navyblazer', 'Navy blazer with gold buttons', 'outer', 'navy', 2, 2, 'both', 'W B'],
  ['trench', 'Beige trench coat', 'outer', 'beige', 2, 2, 'both', 'W K'],
  ['tweed', 'Pink tweed jacket', 'outer', 'pink', 2, 3, 'women', 'B K'],
  ['runners', 'Grey running shoes', 'shoes', 'grey', 2, 1, 'both', 'L'],
  ['retro', 'Cream and green trainers', 'shoes', 'white', 2, 1, 'both', 'C K'],
  ['loafers', 'Burgundy loafers', 'shoes', 'red', 2, 2, 'both', 'W K'],
  ['chelsea', 'Black Chelsea boots', 'shoes', 'black', 3, 2, 'both', 'K D'],
  ['pumps', 'Black pumps', 'shoes', 'black', 1, 3, 'women', 'W B D'],
  ['oxfords', 'Black patent shoes', 'shoes', 'black', 2, 3, 'men', 'B D'],
  ['worktote', 'Black leather tote', 'bag', 'black', 1, 2, 'both', 'W'],
  ['canvas', 'Canvas tote', 'bag', 'beige', 1, 1, 'both', 'C K'],
  ['redbag', 'Red shoulder bag', 'bag', 'red', 1, 3, 'women', 'B D'],
  ['beltbag', 'Black belt bag', 'bag', 'black', 1, 1, 'both', 'L'],
  ['watch', 'Silver watch', 'extra', 'grey', 1, 2, 'both', 'W B D'],
  ['beanie', 'Black beanie', 'extra', 'black', 3, 1, 'both', 'L C'],
  ['pearls', 'Pearl necklace', 'extra', 'white', 1, 3, 'women', 'B D W'],
  ['sunglasses', 'Black sunglasses', 'extra', 'black', 1, 1, 'both', 'L K']
].map(([id, name, type, colour, warm, dressy, wear, events]) => ({ id, name, type, colour, warm, dressy, wear, events: events.split(' ').map(e => FOR[e]), img: `images/items/${id}.webp` }));
// prints and stripes: the stylist never puts two of them together
const PRINT = ['stripes', 'skirt', 'palm'];
// colours that flatter next to the face, by skin undertone
const TONES = { '': 'Not sure', warm: 'Warm', cool: 'Cool' };
const FLATTERS = { warm: ['white', 'beige', 'brown', 'orange', 'yellow', 'green', 'red'], cool: ['white', 'black', 'grey', 'blue', 'navy', 'pink', 'purple', 'red'] };
const WEARS = { both: 'Everything', women: 'Womenswear', men: 'Menswear' };
const samplesFor = wear => SAMPLE.filter(i => wear === 'both' || i.wear === 'both' || i.wear === wear).map(i => ({ ...i }));
