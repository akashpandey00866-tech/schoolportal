async function test() {
  try {
    const a = 1;
    return a;
  } catch (error) {
    console.log(error);
  }
}
module.exports = test;