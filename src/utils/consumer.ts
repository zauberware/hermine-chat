import { createConsumer } from "@rails/actioncable";

export default (baseUrl: string) =>
  createConsumer(`${baseUrl.replace('http', 'ws')}/cable`);
