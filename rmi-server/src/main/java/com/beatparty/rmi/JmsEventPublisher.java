package com.beatparty.rmi;

import com.fasterxml.jackson.databind.ObjectMapper;

import javax.jms.Connection;
import javax.jms.ConnectionFactory;
import javax.jms.DeliveryMode;
import javax.jms.JMSException;
import javax.jms.MessageProducer;
import javax.jms.Session;
import javax.jms.TextMessage;
import javax.jms.Topic;
import javax.naming.Context;
import javax.naming.InitialContext;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;
import java.util.Properties;

public class JmsEventPublisher {

    private final ObjectMapper mapper = new ObjectMapper();
    private Connection connection;
    private Session session;
    private MessageProducer queueProducer;
    private MessageProducer hypeProducer;
    private volatile boolean connected = false;
    private volatile boolean running = true;

    public void init() {
        Thread connector = new Thread(() -> {
            while (running && !tryConnect()) {
                try {
                    Thread.sleep(3000);
                } catch (InterruptedException ie) {
                    Thread.currentThread().interrupt();
                    break;
                }
            }
        }, "rmi-jms-publisher");
        connector.setDaemon(true);
        connector.start();
    }

    private boolean tryConnect() {
        try {
            String brokerOverride = System.getenv("JMS_BROKER_URL");
            Context ctx;
            if (brokerOverride != null && !brokerOverride.isBlank()) {
                Properties props = new Properties();
                try (InputStream is = getClass().getClassLoader().getResourceAsStream("jndi.properties")) {
                    if (is != null) {
                        props.load(is);
                    }
                }
                props.setProperty(Context.PROVIDER_URL, brokerOverride);
                ctx = new InitialContext(props);
            } else {
                ctx = new InitialContext();
            }

            ConnectionFactory factory = (ConnectionFactory) ctx.lookup("ConnectionFactory");
            Topic queueTopic = (Topic) ctx.lookup("queueEvents");
            Topic hypeTopic = (Topic) ctx.lookup("hypeEvents");

            connection = factory.createConnection();
            connection.start();
            session = connection.createSession(false, Session.AUTO_ACKNOWLEDGE);

            queueProducer = session.createProducer(queueTopic);
            queueProducer.setDeliveryMode(DeliveryMode.NON_PERSISTENT);

            hypeProducer = session.createProducer(hypeTopic);
            hypeProducer.setDeliveryMode(DeliveryMode.NON_PERSISTENT);

            connected = true;
            System.out.println("[JMS/JNDI] Connected to ActiveMQ topics via InitialContext (" +
                    (brokerOverride != null ? brokerOverride : "jndi.properties") + ").");
            return true;
        } catch (Exception e) {
            connected = false;
            closeConnections();
            System.err.println("[JMS/JNDI] Waiting for ActiveMQ (" + e.getMessage() + "). Retrying in 3s...");
            return false;
        }
    }

    public synchronized void publishQueueEvent(String eventType, String clubId, Object payload) {
        publish(queueProducer, eventType, clubId, payload);
    }

    public synchronized void publishHypeEvent(String eventType, String clubId, Object payload) {
        publish(hypeProducer, eventType, clubId, payload);
    }

    private void publish(MessageProducer producer, String eventType, String clubId, Object payload) {
        if (!connected || producer == null) {
            return;
        }
        try {
            Map<String, Object> envelope = new HashMap<>();
            envelope.put("eventType", eventType);
            envelope.put("clubId", clubId);
            envelope.put("payload", payload);
            envelope.put("timestamp", System.currentTimeMillis());

            String json = mapper.writeValueAsString(envelope);
            TextMessage msg = session.createTextMessage(json);
            msg.setStringProperty("clubId", clubId);
            msg.setStringProperty("eventType", eventType);
            producer.send(msg);
        } catch (Exception e) {
            System.err.println("[JMS] Failed to publish event " + eventType + ": " + e.getMessage());
        }
    }

    private void closeConnections() {
        try {
            if (queueProducer != null) queueProducer.close();
            if (hypeProducer != null) hypeProducer.close();
            if (session != null) session.close();
            if (connection != null) connection.close();
        } catch (JMSException ignored) {}
    }

    public void close() {
        running = false;
        closeConnections();
    }
}